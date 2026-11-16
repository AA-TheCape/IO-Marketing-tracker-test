import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { accountEmail, provisionInput, rotationInput, accountPage, accountId } from '../src/lib/server/customer-account-input.mjs';
import { readSignInBody, MAX_SIGN_IN_BODY_BYTES } from '../src/lib/server/sign-in-body.mjs';
import { hashPassword, verifyPassword } from '../src/lib/server/auth-primitives.mjs';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('bounded provisioning, normalized email, credential rotation inputs', async () => {
  assert.deepEqual(provisionInput({ email: '  Person@Example.test  ', password: 'long private password' }),
    { email: 'person@example.test', password: 'long private password' });
  for (const email of ['', 'no-at-sign', 'a@example.test ', 'a'.repeat(321) + '@a.test']) {
    if (email === 'a@example.test ') assert.equal(accountEmail(email), 'a@example.test');
    else assert.equal(accountEmail(email), null);
  }
  for (const password of ['short', '😀'.repeat(300), null]) {
    assert.equal(provisionInput({ email: 'person@example.test', password }), null);
    assert.equal(rotationInput({ password }), null);
  }
  assert.deepEqual(rotationInput({ password: 'another long private password' }), { password: 'another long private password' });
  assert.equal(provisionInput([]), null);
  assert.equal(rotationInput(null), null);
  assert.equal(accountId('a9ecf7ca-e0ca-41a3-abd4-2bfb0c854d00'), true);
  assert.equal(accountId('not-an-id'), false);
  assert.equal(accountPage(new URLSearchParams('page=2')), 2);
  for (const query of ['page=0', 'page=10000', 'page=1&page=2', 'search=x', 'page=-1']) {
    assert.equal(accountPage(new URLSearchParams(query)), null);
  }
  const password = '\u0001'.repeat(1024);
  const body = JSON.stringify({ email: 'a@example.test', password });
  assert.ok(Buffer.byteLength(body) <= MAX_SIGN_IN_BODY_BYTES);
  const parsed = await readSignInBody(new Request('https://example.test/api/admin/customer-accounts', { method: 'POST', body }));
  assert.equal(provisionInput(parsed)?.password, password);
  const hash = await hashPassword(password);
  assert.equal(await verifyPassword(password, hash), true);
  assert.notEqual(hash, password);
});

test('provisioning rejects control characters in emails before database access', async () => {
  for (const email of ['a\u0000@example.test', 'a\u0001@example.test', 'a\u007f@example.test', 'a\u0085@example.test', '\ta@example.test']) {
    assert.equal(accountEmail(email), null);
    assert.equal(provisionInput({ email, password: 'long private password' }), null);
  }
  const route = await source('../src/app/api/admin/customer-accounts/route.ts');
  assert.match(route, /const data = provisionInput\(input\);\s*if \(!data\) return Response\.json\(\{ error: 'Invalid account details' \}, \{ status: 400 \}\);\s*try \{\s*const account = await provisionCustomer/);
});

test('account routes are administrator-only, Origin-checked and do not return secrets', async () => {
  const collection = await source('../src/app/api/admin/customer-accounts/route.ts');
  const rotation = await source('../src/app/api/admin/customer-accounts/[id]/credential/route.ts');
  const domain = await source('../src/lib/server/customer-accounts.ts');
  const migration = await source('../migrations/0002_customer_identity.sql');
  const signIn = await source('../src/app/api/customer/sign-in/route.ts');
  for (const route of [collection, rotation]) {
    assert.match(route, /requireAdministrator\(request\)/);
    assert.match(route, /if \(admin instanceof Response\) return admin/);
    assert.match(route, /requireWriteOrigin\(request\)/);
    assert.match(route, /readSignInBody\(request\)/);
    assert.doesNotMatch(route, /requireCustomer|requestCustomer/);
  }
  assert.match(collection, /accountPage\(new URL\(request.url\).searchParams\)/);
  assert.match(collection, /provisionInput\(input\)/);
  assert.match(collection, /error.code === '23505'/);
  assert.match(collection, /customer_accounts_email_lower_unique/);
  assert.match(migration, /CREATE UNIQUE INDEX customer_accounts_email_lower_unique ON customer_accounts \(lower\(email\)\)/);
  assert.match(rotation, /accountId\(id\)/);
  assert.match(rotation, /rotationInput\(input\)/);
  assert.match(domain, /hashPassword\(password\)/);
  assert.match(domain, /INSERT INTO customer_accounts \(email, password_hash\) VALUES \(\$1, \$2\)/);
  assert.match(domain, /SELECT id, email, created_at FROM customer_accounts/);
  assert.match(domain, /RETURNING id, email, created_at/);
  assert.match(domain, /client.query\('BEGIN'\)/);
  assert.match(domain, /UPDATE customer_accounts SET password_hash = \$2 WHERE id = \$1 RETURNING id/);
  assert.match(domain, /UPDATE customer_sessions SET revoked_at = now\(\)/);
  assert.match(domain, /WHERE customer_id = \$1 AND revoked_at IS NULL/);
  assert.match(domain, /client.query\('COMMIT'\)/);
  assert.match(domain, /client.query\('ROLLBACK'\)/);
  assert.match(domain, /client.release\(\)/);
  assert.match(signIn, /FOR SHARE/);
  assert.match(signIn, /client.query\('COMMIT'\)/);
  assert.match(signIn, /INSERT INTO customer_sessions/);
  assert.doesNotMatch(domain, /RETURNING password_hash|console\./);
  assert.doesNotMatch(rotation, /password_hash|console\./);
});

test('protected account screen and provisioning boundary are documented', async () => {
  const page = await source('../src/app/tickets/customers/page.tsx');
  const layout = await source('../src/app/tickets/layout.tsx');
  const ui = await source('../src/app/tickets/customers/customer-accounts.tsx');
  const readme = await source('../README.md');
  assert.match(page, /await pageAdministrator\(\)/);
  assert.match(layout, /href="\/tickets\/customers"/);
  assert.match(ui, /type="password"/);
  assert.match(ui, /autoComplete="new-password"/);
  assert.match(ui, /\/api\/admin\/customer-accounts\/\$\{account.id\}\/credential/);
  assert.doesNotMatch(ui, /password_hash|mailto:/);
  assert.match(readme, /outside.*app/);
  assert.match(readme, /no public registration or automated email/);
});
