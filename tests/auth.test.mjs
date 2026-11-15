import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, newSessionToken, tokenHash, validSessionToken,
  isAllowedWriteOrigin, SESSION_COOKIE } from '../src/lib/server/auth-primitives.mjs';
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
  assert.match(login, /tokenHash\(token\)/);
  assert.match(logout, /revoked_at = now\(\)/);
  assert.match(logout, /maxAge: 0/);
});
