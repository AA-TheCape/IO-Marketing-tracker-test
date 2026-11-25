import { NextResponse } from 'next/server';
import { requestSessionToken, requireWriteOrigin } from '@/lib/server/auth';
import { getPool } from '@/lib/server/db';
import { CUSTOMER_SESSION_COOKIE, tokenHash, validSessionToken } from '@/lib/server/auth-primitives.mjs';

export async function POST(request: Request) {
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const token = requestSessionToken(request, CUSTOMER_SESSION_COOKIE);
  if (validSessionToken(token)) {
    await getPool().query(
      'UPDATE customer_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash(token)],
    );
  }
  // Sign-out is idempotent, even for an absent or expired session.
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, '', {
    secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
