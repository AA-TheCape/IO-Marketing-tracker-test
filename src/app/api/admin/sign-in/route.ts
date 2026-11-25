import { NextResponse } from 'next/server';
import { getPool } from '@/lib/server/db';
import { requireWriteOrigin } from '@/lib/server/auth';
import { verifyPassword } from '@/lib/server/auth-crypto';
import { newSessionToken, tokenHash, validPassword, SESSION_COOKIE, SESSION_DURATION_SECONDS } from '@/lib/server/auth-primitives.mjs';
import { readSignInBody } from '@/lib/server/sign-in-body.mjs';

export async function POST(request: Request) {
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  let input: unknown;
  try {
    input = await readSignInBody(request);
  } catch {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 400 });
  }
  const data = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const email = data.email;
  const password = data.password;
  // A dummy KDF run for unknown users reduces account-existence timing leaks.
  const validEmail = typeof email === 'string' && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const result = validEmail ? await getPool().query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM administrators WHERE lower(email) = lower($1)', [email],
  ) : { rows: [] };
  const admin = result.rows[0];
  const verified = await verifyPassword(typeof password === 'string' ? password : '', admin?.password_hash ?? null);
  if (!validEmail || !validPassword(password) || !admin || !verified) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const token = newSessionToken();
  await getPool().query(
    `INSERT INTO administrator_sessions (administrator_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`,
    [admin.id, tokenHash(token)],
  );
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    secure: true, httpOnly: true, sameSite: 'strict', path: '/', maxAge: SESSION_DURATION_SECONDS,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
