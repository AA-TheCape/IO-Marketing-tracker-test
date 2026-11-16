import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getPool } from './db';
import { getServerConfig } from './config';
import { CUSTOMER_SESSION_COOKIE, isAllowedWriteOrigin, SESSION_COOKIE, tokenHash, validSessionToken } from './auth-primitives.mjs';

export type Administrator = { id: string; email: string };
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


export async function currentAdministrator(token: string | undefined): Promise<Administrator | null> {
  if (!validSessionToken(token)) return null;
  const result = await getPool().query<Administrator>(
    `SELECT a.id, a.email FROM administrator_sessions s
     JOIN administrators a ON a.id = s.administrator_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [tokenHash(token)],
  );
  return result.rows[0] ?? null;
}

export async function pageAdministrator(): Promise<Administrator> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const admin = await currentAdministrator(token);
  if (!admin) redirect('/sign-in');
  return admin;
}

export async function requestAdministrator(request: Request): Promise<Administrator | null> {
  // Route handlers receive the cookie from the Request, not an untrusted body/header identity.
  return currentAdministrator(requestSessionToken(request, SESSION_COOKIE));
}

export async function requireAdministrator(request: Request): Promise<Administrator | Response> {
  return (await requestAdministrator(request)) ?? Response.json({ error: 'Unauthorized' }, { status: 401 });
}

export function requireWriteOrigin(request: Request): Response | null {
  if (!isAllowedWriteOrigin(request.headers.get('origin'), getServerConfig().appOrigin)) {
    return Response.json({ error: 'Invalid Origin' }, { status: 403 });
  }
  return null;
}

