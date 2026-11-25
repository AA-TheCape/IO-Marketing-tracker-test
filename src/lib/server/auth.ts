import "server-only";

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CUSTOMER_SESSION_COOKIE, SESSION_COOKIE as TICKET_SESSION_COOKIE, tokenHash, validSessionToken, isAllowedWriteOrigin } from "./auth-primitives.mjs";
import { getServerConfig } from "./config";
import { getPool } from "./db";
import type { ApiError, ApiErrorCode } from "../contracts";
import { query } from "./db";
import { newSessionToken, sessionTokenHash } from "./auth-crypto";
import { canonicalOrigin, sameWriteOrigin } from "./origin";

export const SESSION_COOKIE = "__Host-mt-session";
const SESSION_SECONDS = 8 * 60 * 60;

export function authError(code: ApiErrorCode, message: string, status: number): NextResponse<ApiError> {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** Call for every POST/PATCH/PUT/DELETE, including login and logout, before any side effects. */
export function checkWriteOrigin(request: Request): NextResponse<ApiError> | null {
  // Missing or misconfigured APP_ORIGIN is a deployment error, never permission to write.
  let expected: string;
  try { expected = canonicalOrigin(process.env.APP_ORIGIN); }
  catch { return authError("FORBIDDEN", "Write origin is not configured", 403); }
  return sameWriteOrigin(request.headers.get("origin"), expected)
    ? null : authError("FORBIDDEN", "Cross-origin write rejected", 403);
}

export function readSessionToken(request: Request): string | null {
  // Do not accept duplicate cookies; a proxy/browser discrepancy must not select a token.
  const matches = (request.headers.get("cookie") ?? "").split(";")
    .map((part) => part.trim()).filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(SESSION_COOKIE.length + 1);
  return sessionTokenHash(token) ? token : null;
}

export async function administratorForToken(token: string | null): Promise<string | null> {
  const hash = token && sessionTokenHash(token);
  if (!hash) return null;
  const result = await query<{ administrator_id: string }>(
    `SELECT s.administrator_id FROM sessions s
     JOIN administrators a ON a.id = s.administrator_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [hash]);
  return result.rows[0]?.administrator_id ?? null;
}

export async function createSession(administratorId: string): Promise<{ token: string; expiresAt: string }> {
  const token = newSessionToken();
  const hash = sessionTokenHash(token)!;
  const result = await query<{ expires_at: Date }>(
    `INSERT INTO sessions (administrator_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '8 hours') RETURNING expires_at`, [administratorId, hash]);
  return { token, expiresAt: result.rows[0].expires_at.toISOString() };
}

export async function revokeSession(token: string | null): Promise<void> {
  const hash = token && sessionTokenHash(token);
  if (hash) await query(
    "UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()", [hash]);
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: SESSION_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0,
  });
}

type GuardResult = { ok: true; administratorId: string } | { ok: false; response: NextResponse<ApiError> };

/** Use for every protected GET. Never rely on cookie presence without the database lookup. */
export async function guardRead(request: Request): Promise<GuardResult> {
  const administrator = await requestAdministrator(request);
  if (!administrator) return { ok: false, response: authError("UNAUTHENTICATED", "Sign in required", 401) };
  return { ok: true, administratorId: administrator.id };
}

/** Use for every protected mutation; validates origin even for an unauthenticated request. */
export async function guardWrite(request: Request): Promise<GuardResult> {
  const rejected = checkWriteOrigin(request);
  if (rejected) return { ok: false, response: rejected };
  return guardRead(request);
}

// Ticket routes retain their original API and cookie contract. Both session types
// resolve to the same administrator identity and enforce expiry and revocation.
export type Customer = { id: string; email: string };

// Never accept an identity from request data. Reject duplicate cookies rather than
// allowing a proxy and the application to disagree about which token was used.
export function requestSessionToken(request: Request, name: string): string | undefined {
  const matches = (request.headers.get('cookie') ?? '').split(';').map((item) => item.trim())
    .filter((item) => item.startsWith(`${name}=`));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : undefined;
}

export async function currentCustomer(token: string | undefined): Promise<Customer | null> {
  if (!validSessionToken(token)) return null;
  const result = await getPool().query<Customer>(
    `SELECT a.id, a.email FROM customer_sessions s
     JOIN customer_accounts a ON a.id = s.customer_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [tokenHash(token)],
  );
  return result.rows[0] ?? null;
}

export async function pageCustomer(): Promise<Customer> {
  const token = (await cookies()).get(CUSTOMER_SESSION_COOKIE)?.value;
  const customer = await currentCustomer(token);
  if (!customer) redirect('/customer/sign-in');
  return customer;
}

export async function requestCustomer(request: Request): Promise<Customer | null> {
  return currentCustomer(requestSessionToken(request, CUSTOMER_SESSION_COOKIE));
}

export async function requireCustomer(request: Request): Promise<Customer | Response> {
  return (await requestCustomer(request)) ?? Response.json({ error: 'Unauthorized' }, { status: 401 });
}


export type Administrator = { id: string; email: string };
export async function currentAdministrator(token: string | undefined): Promise<Administrator | null> {
  if (!validSessionToken(token)) return null;
  const result = await getPool().query<Administrator>(
    `SELECT a.id, a.email FROM administrator_sessions s
     JOIN administrators a ON a.id = s.administrator_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [tokenHash(token)]);
  return result.rows[0] ?? null;
}
export async function pageAdministrator(): Promise<Administrator> {
  const ticketToken = (await cookies()).get(TICKET_SESSION_COOKIE)?.value;
  const ticketAdmin = await currentAdministrator(ticketToken);
  if (ticketAdmin) return ticketAdmin;
  const campaignToken = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = await administratorForToken(campaignToken ?? null);
  if (id) {
    const result = await query<Administrator>("SELECT id, email FROM administrators WHERE id = $1", [id]);
    if (result.rows[0]) return result.rows[0];
  }
  redirect('/sign-in');
}
export async function requestAdministrator(request: Request): Promise<Administrator | null> {
  const matches = (request.headers.get('cookie') ?? '').split(';').map(item => item.trim())
    .filter(item => item.startsWith(`${TICKET_SESSION_COOKIE}=`));
  if (matches.length === 1) {
    const admin = await currentAdministrator(matches[0].slice(TICKET_SESSION_COOKIE.length + 1));
    if (admin) return admin;
  }
  const id = await administratorForToken(readSessionToken(request));
  if (!id) return null;
  const result = await query<Administrator>("SELECT id, email FROM administrators WHERE id = $1", [id]);
  return result.rows[0] ?? null;
}
export async function revokeTicketSession(request: Request): Promise<void> {
  const matches = (request.headers.get('cookie') ?? '').split(';').map(item => item.trim())
    .filter(item => item.startsWith(`${TICKET_SESSION_COOKIE}=`));
  const token = matches.length === 1 ? matches[0].slice(TICKET_SESSION_COOKIE.length + 1) : undefined;
  if (validSessionToken(token)) {
    await getPool().query('UPDATE administrator_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash(token)]);
  }
}
export function clearTicketCookie(response: NextResponse): void {
  response.cookies.set(TICKET_SESSION_COOKIE, '', {
    secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0,
  });
}
export async function requireAdministrator(request: Request): Promise<Administrator | Response> {
  return (await requestAdministrator(request)) ?? Response.json({ error: 'Unauthorized' }, { status: 401 });
}
export function requireWriteOrigin(request: Request): Response | null {
  let origin: string;
  try { origin = getServerConfig().appOrigin; }
  catch { return Response.json({ error: 'Invalid Origin' }, { status: 403 }); }
  return isAllowedWriteOrigin(request.headers.get('origin'), origin) ? null :
    Response.json({ error: 'Invalid Origin' }, { status: 403 });
}
