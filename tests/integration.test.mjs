import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadMigrations, pendingMigrations, connectionSettings } from '../scripts/migrate.mjs';
import { hashPassword } from '../src/lib/server/auth-primitives.mjs';
import { verifyPassword } from '../src/lib/server/auth-crypto.ts';

const source = (file) => readFile(new URL(file, import.meta.url), 'utf8');

test('single root route exposes ticket entry and campaign workspace without bypassing protected layouts', async () => {
  const { readdir } = await import('node:fs/promises');
  const app = new URL('../src/app/', import.meta.url);
  const root = await source('../src/app/page.tsx');
  assert.match(root, /href="\/tickets"/);
  assert.match(root, /href="\/campaigns"/);
  assert.match(root, /href="\/leads"/);
  const groups = (await readdir(app, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^\(.*\)$/.test(entry.name));
  for (const group of groups) {
    assert.ok(!(await readdir(new URL(`${group.name}/`, app))).includes('page.tsx'),
      `${group.name} must not declare a second root page`);
  }
  assert.match(await source('../src/app/(protected)/layout.tsx'), /ProtectedShell/);
  assert.match(await source('../src/app/tickets/layout.tsx'), /pageAdministrator\(\)/);
});

test('both provisioning encodings authenticate against the shared administrator', async () => {
  const password = 'a long private secret';
  assert.equal(await verifyPassword(password, await hashPassword(password)), true);
  assert.equal(await verifyPassword('wrong private secret', await hashPassword(password)), false);
  const campaignLogin = await source('../src/app/api/auth/login/route.ts');
  const ticketLogin = await source('../src/app/api/admin/sign-in/route.ts');
  assert.match(campaignLogin, /WHERE singleton = true/);
  assert.match(ticketLogin, /FROM administrators WHERE lower\(email\)/);
  for (const route of [campaignLogin, ticketLogin]) assert.match(route, /verifyPassword\(/);
  for (const file of ['../src/app/api/auth/logout/route.ts', '../src/app/api/admin/sign-out/route.ts']) {
    const logout = await source(file);
    assert.match(logout, /revokeSession\(readSessionToken\(request\)\)/);
    assert.match(logout, /clearSessionCookie\(response\)/);
  }
  assert.match(await source('../src/app/api/auth/logout/route.ts'), /revokeTicketSession\(request\)/);
  assert.match(await source('../src/app/api/admin/sign-out/route.ts'), /UPDATE administrator_sessions SET revoked_at/);
});

test('both protected APIs accept either administrator session and both sign-outs revoke both sessions', async () => {
  const auth = await source('../src/lib/server/auth.ts');
  assert.match(auth, /guardRead\(request: Request\)[\s\S]*?requestAdministrator\(request\)/);
  assert.match(auth, /requireAdministrator\(request: Request\)[\s\S]*?requestAdministrator\(request\)/);
  assert.match(auth, /requestAdministrator\(request: Request\)[\s\S]*?currentAdministrator\(/);
  assert.match(auth, /requestAdministrator\(request: Request\)[\s\S]*?administratorForToken\(readSessionToken\(request\)\)/);
  assert.match(auth, /currentAdministrator\([\s\S]*?revoked_at IS NULL AND s\.expires_at > now\(\)/);
  assert.match(auth, /administratorForToken\([\s\S]*?revoked_at IS NULL AND s\.expires_at > now\(\)/);
  for (const path of ['../src/app/api/auth/logout/route.ts', '../src/app/api/admin/sign-out/route.ts']) {
    const route = await source(path);
    assert.match(route, /revokeSession\(readSessionToken\(request\)\)/);
    assert.match(route, /revokeTicketSession\(request\)|administrator_sessions SET revoked_at/,
      'both sign-outs must revoke the legacy ticket session');
    assert.match(route, /clearSessionCookie\(response\)/);
    assert.match(route, /clearTicketCookie\(response\)|response\.cookies\.set\(SESSION_COOKIE, ''/);
  }
});

test('migration history preserves the released ticket baseline and adds campaign tables without duplicate admins', async () => {
  const [ticket, campaign] = await loadMigrations();
  assert.equal(ticket.name, '0001_baseline.sql');
  assert.equal(campaign.name, '0002_campaigns_and_leads.sql');
  assert.match(ticket.sql, /CREATE TABLE administrators/);
  assert.doesNotMatch(campaign.sql, /CREATE TABLE administrators/);
  assert.match(campaign.sql, /ALTER TABLE administrators ADD CONSTRAINT administrators_singleton UNIQUE/);
  for (const name of ['sessions', 'campaigns', 'leads']) assert.match(campaign.sql, new RegExp(`CREATE TABLE ${name} \\(`));
  assert.deepEqual(pendingMigrations([ticket, campaign], [{ name: ticket.name, checksum: ticket.checksum }]), [campaign]);
});

test('migration and application settings are separate, TLS-verifying and fail closed', async () => {
  const old = { ...process.env };
  try {
    process.env.MIGRATION_DATABASE_URL = 'postgresql://user:pass@db.internal/test';
    process.env.MIGRATION_DATABASE_CA_CERT = '-----BEGIN CERTIFICATE-----\\ntrusted\\n-----END CERTIFICATE-----';
    const settings = connectionSettings();
    assert.equal(settings.ssl.rejectUnauthorized, true);
    assert.match(settings.ssl.ca, /CERTIFICATE-----\ntrusted/);
    process.env.MIGRATION_DATABASE_URL += '?sslmode=disable';
    assert.throws(() => connectionSettings(), /TLS URL options/);
    process.env.MIGRATION_DATABASE_URL = 'postgresql://user:pass@db.internal/test';
    process.env.DATABASE_URL = 'postgresql://runtime:pass@db.internal/test';
    process.env.DATABASE_CA_CERT = process.env.MIGRATION_DATABASE_CA_CERT;
    assert.match(connectionSettings('application').connectionString, /runtime/);
    assert.match(connectionSettings().connectionString, /user/);
  } finally {
    for (const name of ['DATABASE_URL', 'DATABASE_CA_CERT', 'MIGRATION_DATABASE_URL', 'MIGRATION_DATABASE_CA_CERT']) {
      if (old[name] === undefined) delete process.env[name]; else process.env[name] = old[name];
    }
  }
  const config = await source('../src/lib/server/config.ts');
  const pool = await source('../src/lib/server/db.ts');
  assert.match(pool, /rejectUnauthorized: true/);
  assert.match(config, /DATABASE_CA_CERT/);
  assert.match(config, /APP_ORIGIN/);
});
