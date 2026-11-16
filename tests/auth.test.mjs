import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, validPassword, newSessionToken, tokenHash, validSessionToken,
  isAllowedWriteOrigin, SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/lib/server/auth-primitives.mjs';
import { readSignInBody, MAX_SIGN_IN_BODY_BYTES } from '../src/lib/server/sign-in-body.mjs';
import { validSignInEmail } from '../src/lib/server/customer-account-input.mjs';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('password hashes are salted, versioned and verified; unknown account fails', async () => {
  const first = await hashPassword('a long private secret');
  const second = await hashPassword('a long private secret');
  assert.notEqual(first, second);
  assert.match(first, /^scrypt:v1:[0-9a-f]{64}:[0-9a-f]{128}$/);
  assert.equal(await verifyPassword('a long private secret', first), true);
  assert.equal(await verifyPassword('wrong password', first), false);
  assert.equal(await verifyPassword('a long private secret', null), false);
  assert.equal(await verifyPassword('a long private secret', 'invalid'), false);
});

test('a provisionable 1024-byte escaped password survives the browser sign-in body limit', async () => {
  const password = '\u0001'.repeat(1024);
  const maxEmail = `${'\u0001'.repeat(317)}@a.`; // Maximum accepted email length, also JSON-escaped.
  assert.equal(maxEmail.length, 320);
  assert.ok(validPassword(password));
  const hash = await hashPassword(password); // Same validation and hashing used by bootstrap.
  for (const email of ['admin@example.test', maxEmail]) {
    const body = JSON.stringify({ email, password }); // Same serialization used by the sign-in form.
    assert.ok(Buffer.byteLength(body) > 4096);
    assert.ok(Buffer.byteLength(body) <= MAX_SIGN_IN_BODY_BYTES);
    for (const headers of [{}, { 'content-length': String(Buffer.byteLength(body)) }]) {
      const input = await readSignInBody(new Request('https://example.test/api/admin/sign-in', {
        method: 'POST', headers, body,
      }));
      assert.equal(input.email, email);
      assert.equal(await verifyPassword(input.password, hash), true);
    }
  }
  const oversized = JSON.stringify({ email: maxEmail, password: password + '\u0001'.repeat(100) });
  assert.ok(Buffer.byteLength(oversized) > MAX_SIGN_IN_BODY_BYTES);
  await assert.rejects(readSignInBody(new Request('https://example.test/api/admin/sign-in', {
    method: 'POST', body: oversized,
  })), /Body too large/);
  await assert.rejects(readSignInBody(new Request('https://example.test/api/admin/sign-in', {
    method: 'POST', headers: { 'content-length': String(Buffer.byteLength(oversized)) }, body: oversized,
  })), /Body too large/);
});

test('sessions use unpredictable opaque tokens and only their hashes are persisted', () => {
  const token = newSessionToken();
  assert.ok(validSessionToken(token));
  assert.notEqual(token, newSessionToken());
  assert.match(tokenHash(token), /^[0-9a-f]{64}$/);
  assert.notEqual(tokenHash(token), token);
  assert.equal(validSessionToken('not-a-token'), false);
  assert.equal(SESSION_COOKIE, '__Host-admin_session');
});

test('write Origin must be present and exactly match HTTPS APP_ORIGIN', () => {
  const allowed = 'https://tracker.example.com';
  for (const origin of [null, '', 'null', 'https://evil.example.com',
    'http://tracker.example.com', 'https://tracker.example.com:443',
    'https://tracker.example.com.evil.com']) {
    assert.equal(isAllowedWriteOrigin(origin, allowed), false);
  }
  assert.equal(isAllowedWriteOrigin(allowed, allowed), true);
});

test('guards and routes enforce session expiry, revocation, Origin and cookie flags', async () => {
  const auth = await source('../src/lib/server/auth.ts');
  const login = await source('../src/app/api/admin/sign-in/route.ts');
  const logout = await source('../src/app/api/admin/sign-out/route.ts');
  const page = await source('../src/app/tickets/layout.tsx');
  assert.match(auth, /s\.expires_at > now\(\)/);
  assert.match(auth, /s\.revoked_at IS NULL/);
  assert.match(auth, /if \(!validSessionToken\(token\)\) return null/);
  assert.match(auth, /redirect\('\/sign-in'\)/);
  assert.match(auth, /status: 401/);
  assert.match(page, /pageAdministrator\(\)/);
  for (const route of [login, logout]) {
    assert.match(route, /requireWriteOrigin\(request\)/);
    assert.match(route, /secure: true, httpOnly: true, sameSite: 'strict', path: '\/'/);
  }
  assert.match(login, /readSignInBody\(request\)/);
  assert.match(login, /tokenHash\(token\)/);
  assert.match(logout, /revoked_at = now\(\)/);
  assert.match(logout, /maxAge: 0/);
});

test('customer credentials and session tokens are separate from administrator identity', async () => {
  const auth = await source('../src/lib/server/auth.ts');
  const login = await source('../src/app/api/customer/sign-in/route.ts');
  assert.equal(CUSTOMER_SESSION_COOKIE, '__Host-customer_session');
  assert.notEqual(CUSTOMER_SESSION_COOKIE, SESSION_COOKIE);
  assert.match(login, /FROM customer_accounts WHERE lower\(email\) = lower\(\$1\)/);
  assert.doesNotMatch(login, /FROM administrators/);
  assert.match(login, /verifyPassword\(password, customer\?\.password_hash \?\? null\)/);
  assert.match(login, /!validEmail \|\| !validPassword\(password\) \|\| !customer \|\| !verified/);
  assert.match(login, /status: 401/);
  assert.match(login, /readSignInBody\(request\)/);
  assert.match(login, /INSERT INTO customer_sessions \(customer_id, token_hash, expires_at\)/);
  assert.match(login, /tokenHash\(token\)/);
  assert.match(login, /newSessionToken\(\)/);
  assert.match(auth, /FROM customer_sessions s\s+JOIN customer_accounts a ON a.id = s.customer_id/);
  assert.match(auth, /s\.token_hash = \$1 AND s\.revoked_at IS NULL AND s\.expires_at > now\(\)/);
  assert.match(auth, /if \(!validSessionToken\(token\)\) return null/);
  assert.match(auth, /requestSessionToken\(request, CUSTOMER_SESSION_COOKIE\)/);
  assert.match(auth, /return matches.length === 1/); // Missing or duplicate cookies are rejected.
  assert.match(auth, /return \(await requestCustomer\(request\)\) \?\? Response.json\(\{ error: 'Unauthorized' \}, \{ status: 401 \}\)/);
  assert.doesNotMatch(auth.match(/export async function currentCustomer[\s\S]*?export async function pageCustomer/)?.[0] ?? '', /administrator_sessions/);
});

test('customer sign-in rejects control-character emails before lookup with generic credentials error', async () => {
  assert.equal(validSignInEmail('person@example.test'), true);
  for (const email of ['a\u0000@example.test', 'a\u0001@example.test', 'a\u001f@example.test',
    'a\u007f@example.test', 'a\u0085@example.test', 'a\u009f@example.test']) {
    assert.equal(validSignInEmail(email), false);
  }
  const login = await source('../src/app/api/customer/sign-in/route.ts');
  assert.match(login, /const validEmail = validSignInEmail\(email\);[\s\S]*?const result = validEmail \? await client\.query/);
  assert.match(login, /const result = validEmail \? await client\.query[\s\S]*?\) : \{ rows: \[\] \};/);
  assert.match(login, /verifyPassword\(password, customer\?\.password_hash \?\? null\);\s*if \(!validEmail \|\| !validPassword\(password\) \|\| !customer \|\| !verified\) \{\s*await client\.query\('ROLLBACK'\);\s*return NextResponse\.json\(\{ error: 'Invalid credentials' \}, \{ status: 401 \}\)/);
});

test('customer pages redirect and both session writes enforce Origin and secure cookie flags', async () => {
  const auth = await source('../src/lib/server/auth.ts');
  const layout = await source('../src/app/customer/tickets/layout.tsx');
  const login = await source('../src/app/api/customer/sign-in/route.ts');
  const logout = await source('../src/app/api/customer/sign-out/route.ts');
  assert.match(auth, /if \(!customer\) redirect\('\/customer\/sign-in'\)/);
  assert.match(layout, /await pageCustomer\(\)/);
  for (const route of [login, logout]) {
    assert.match(route, /requireWriteOrigin\(request\)/);
    assert.match(route, /secure: true, httpOnly: true, sameSite: 'strict', path: '\/'/);
    assert.match(route, /response.cookies.set\(CUSTOMER_SESSION_COOKIE/);
  }
  assert.match(logout, /requestSessionToken\(request, CUSTOMER_SESSION_COOKIE\)/);
  assert.match(logout, /if \(validSessionToken\(token\)\)/);
  assert.match(logout, /UPDATE customer_sessions SET revoked_at = now\(\) WHERE token_hash = \$1 AND revoked_at IS NULL/);
  assert.match(logout, /maxAge: 0/);
  assert.doesNotMatch(logout, /administrator_sessions|response\.cookies\.set\(SESSION_COOKIE,/);
  assert.equal(await verifyPassword('wrong password', await hashPassword('customer password secret')), false);
  assert.equal(await verifyPassword('customer password secret', null), false);
  assert.equal(validSessionToken(undefined), false);
  assert.equal(isAllowedWriteOrigin(null, 'https://tracker.example.com'), false);
  assert.equal(isAllowedWriteOrigin('https://other.example.com', 'https://tracker.example.com'), false);
});
