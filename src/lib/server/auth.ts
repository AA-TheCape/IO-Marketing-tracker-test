import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getPool } from './db';
import { getServerConfig } from './config';
import { isAllowedWriteOrigin, SESSION_COOKIE, tokenHash, validSessionToken } from './auth-primitives.mjs';

export type Administrator = { id: string; email: string };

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
  const cookieHeader = request.headers.get('cookie') ?? '';
  const matches = cookieHeader.split(';').map((item) => item.trim()).filter((item) => item.startsWith(`${SESSION_COOKIE}=`));
  if (matches.length !== 1) return null;
  return currentAdministrator(matches[0].slice(SESSION_COOKIE.length + 1));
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

