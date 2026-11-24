import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadMigrations, pendingMigrations } from '../scripts/migrate.mjs';

test('baseline contains the Feature 1 schema and leaves room for additive customer references', async () => {
  const [baseline] = await loadMigrations();
  assert.equal(baseline.name, '0001_baseline.sql');
  const sql = baseline.sql;
  for (const table of ['administrators', 'administrator_sessions', 'tickets', 'ticket_comments']) {
    assert.match(sql, new RegExp(`CREATE TABLE ${table} \\(`));
  }
  assert.match(sql, /id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/);
  assert.match(sql, /administrator_id uuid NOT NULL REFERENCES administrators\(id\) ON DELETE RESTRICT/g);
  assert.match(sql, /ticket_id uuid NOT NULL REFERENCES tickets\(id\) ON DELETE RESTRICT/);
  assert.match(sql, /status IN \('open', 'in_progress', 'resolved', 'closed'\)/);
  assert.match(sql, /priority IN \('low', 'normal', 'high', 'urgent'\)/);
  assert.match(sql, /deleted_at timestamptz\s*[,\n)]/);
  assert.match(sql, /tickets_active_recent[\s\S]*?WHERE deleted_at IS NULL/);
  assert.match(sql, /tickets_active_filters[\s\S]*?WHERE deleted_at IS NULL/);
  assert.match(sql, /ticket_comments_chronological[\s\S]*?\(ticket_id, created_at ASC, id ASC\)/);
  assert.match(sql, /body text NOT NULL CHECK \(length\(btrim\(body\)\) BETWEEN 1 AND 5000\)/);
  assert.match(sql, /CREATE TRIGGER ticket_comments_immutable BEFORE UPDATE OR DELETE ON ticket_comments/);
  assert.doesNotMatch(sql, /CREATE TABLE customers|customer_id uuid|customer_author_id uuid/);
  // Existing administrator authors remain referentially intact if a later migration
  // adds nullable customer authors and relaxes the administrator NOT NULL constraint.
});

test('migration history is an immutable ordered prefix', async () => {
  const migrations = await loadMigrations();
  assert.deepEqual(pendingMigrations(migrations, []), migrations);
  assert.deepEqual(pendingMigrations(migrations, [{ name: migrations[0].name, checksum: migrations[0].checksum }]), migrations.slice(1));
  assert.deepEqual(pendingMigrations(migrations, migrations.map(({ name, checksum }) => ({ name, checksum }))), []);
  assert.match(migrations[1].sql, /ALTER TABLE administrators ADD COLUMN singleton/);
  for (const table of ['sessions', 'campaigns', 'leads']) {
    assert.match(migrations[1].sql, new RegExp(`CREATE TABLE ${table} \\(`));
  }
  assert.throws(() => pendingMigrations(migrations, [{ name: migrations[0].name, checksum: 'changed' }]));
  assert.throws(() => pendingMigrations(migrations, [{ name: '0000_other.sql', checksum: migrations[0].checksum }]));
  assert.throws(() => pendingMigrations(migrations, [{ name: migrations[0].name, checksum: migrations[0].checksum }, { name: migrations[1].name, checksum: 'changed' }]));
});

test('migration numbering rejects gaps and duplicate versions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'marketing-migrations-'));
  try {
    await writeFile(join(dir, '0001_first.sql'), 'SELECT 1');
    await writeFile(join(dir, '0003_third.sql'), 'SELECT 3');
    await assert.rejects(loadMigrations(dir), /no gaps/);
    await rm(join(dir, '0003_third.sql'));
    await writeFile(join(dir, '0001_second.sql'), 'SELECT 2');
    await assert.rejects(loadMigrations(dir), /duplicate numbers/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
