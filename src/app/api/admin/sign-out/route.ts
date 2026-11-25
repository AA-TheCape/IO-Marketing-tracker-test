import { NextResponse } from 'next/server';
import { requireWriteOrigin, revokeSession, readSessionToken, clearSessionCookie } from '@/lib/server/auth';
import { getPool } from '@/lib/server/db';
import { SESSION_COOKIE, tokenHash, validSessionToken } from '@/lib/server/auth-primitives.mjs';

export async function POST(request: Request) {
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const cookies = (request.headers.get('cookie') ?? '').split(';').map((item) => item.trim())
    .filter((item) => item.startsWith(`${SESSION_COOKIE}=`));
  const token = cookies.length === 1 ? cookies[0].slice(SESSION_COOKIE.length + 1) : undefined;
  if (validSessionToken(token)) {
    await getPool().query(
      'UPDATE administrator_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash(token)],
    );
  }
  await revokeSession(readSessionToken(request));
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  response.cookies.set(SESSION_COOKIE, '', {
    secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
