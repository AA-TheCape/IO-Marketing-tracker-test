import "server-only";

import { NextResponse } from "next/server";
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
  const administratorId = await administratorForToken(readSessionToken(request));
  if (!administratorId) return { ok: false, response: authError("UNAUTHENTICATED", "Sign in required", 401) };
  return { ok: true, administratorId };
}

/** Use for every protected mutation; validates origin even for an unauthenticated request. */
export async function guardWrite(request: Request): Promise<GuardResult> {
  const rejected = checkWriteOrigin(request);
  if (rejected) return { ok: false, response: rejected };
  return guardRead(request);
}
