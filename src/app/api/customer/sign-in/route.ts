import { NextResponse } from 'next/server';
import { requireWriteOrigin } from '@/lib/server/auth';
import { getPool } from '@/lib/server/db';
import { CUSTOMER_SESSION_COOKIE, newSessionToken, tokenHash, verifyPassword, validPassword, SESSION_DURATION_SECONDS } from '@/lib/server/auth-primitives.mjs';
import { readSignInBody } from '@/lib/server/sign-in-body.mjs';

export async function POST(request: Request) {
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  let input: unknown;
  try { input = await readSignInBody(request); }
  catch { return NextResponse.json({ error: 'Invalid credentials' }, { status: 400 }); }

  const data = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const { email, password } = data;
  const validEmail = typeof email === 'string' && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const result = validEmail ? await getPool().query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM customer_accounts WHERE lower(email) = lower($1)', [email],
  ) : { rows: [] };
  const customer = result.rows[0];
  // Do the same KDF work for an unknown account; never consult administrators.
  const verified = await verifyPassword(password, customer?.password_hash ?? null);
  if (!validEmail || !validPassword(password) || !customer || !verified) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const token = newSessionToken();
  await getPool().query(
    `INSERT INTO customer_sessions (customer_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`,
    [customer.id, tokenHash(token)],
  );
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, token, {
    secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: SESSION_DURATION_SECONDS,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
