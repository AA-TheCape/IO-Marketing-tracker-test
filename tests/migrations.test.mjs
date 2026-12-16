import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadMigrations, pendingMigrations } from '../scripts/migrate.mjs';

test('baseline contains the Feature 1 schema and leaves room for additive customer references', async () => {
  const [baseline] = await loadMigrations();
  assert.equal(baseline.name, '0001_baseline.sql');
  // The applied predecessor must not change: the runner compares this checksum in production.
  assert.equal(baseline.checksum, '8170fbb5e0bb5baeae896844efa0ab5ea8ac94548522072dea12679e75e2b238');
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

test('customer schema appends to the baseline without changing historical ownership or attribution', async () => {
  const [baseline, campaign, customer] = await loadMigrations();
  assert.equal(campaign.name, '0002_campaigns_and_leads.sql');
  assert.equal(customer.name, '0003_customer_identity.sql');
  assert.match(baseline.sql, /administrator_id uuid NOT NULL REFERENCES administrators\(id\) ON DELETE RESTRICT/);
  assert.match(baseline.sql, /CREATE TRIGGER ticket_comments_immutable BEFORE UPDATE OR DELETE ON ticket_comments/);
  assert.doesNotMatch(baseline.sql, /customer_accounts|customer_author_id uuid|customer_id uuid/);

  const sql = customer.sql;
  assert.match(sql, /CREATE TABLE customer_accounts \([\s\S]*?id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\),[\s\S]*?email text NOT NULL[\s\S]*?password_hash text NOT NULL[\s\S]*?created_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /CREATE UNIQUE INDEX customer_accounts_email_lower_unique ON customer_accounts \(lower\(email\)\)/);
  assert.match(sql, /CREATE TABLE customer_sessions \([\s\S]*?customer_id uuid NOT NULL REFERENCES customer_accounts\(id\) ON DELETE RESTRICT,[\s\S]*?token_hash text NOT NULL UNIQUE CHECK[\s\S]*?expires_at timestamptz NOT NULL,[\s\S]*?revoked_at timestamptz/);
  assert.match(sql, /CONSTRAINT customer_sessions_expiration CHECK \(expires_at > created_at\)/);
  assert.match(sql, /customer_sessions_active_by_customer\s+ON customer_sessions \(customer_id, expires_at\) WHERE revoked_at IS NULL/);

  // The nullable column leaves all existing tickets unlinked; email never confers ownership.
  assert.match(sql, /ALTER TABLE tickets ADD COLUMN customer_id uuid REFERENCES customer_accounts\(id\) ON DELETE RESTRICT;/);
  assert.doesNotMatch(sql, /ALTER TABLE tickets\s+ALTER COLUMN customer_id\s+SET NOT NULL|ALTER TABLE tickets\s+ADD COLUMN customer_id[^;]*\b(?:NOT NULL|DEFAULT)\b/i);
  assert.match(sql, /tickets_active_by_customer\s+ON tickets \(customer_id, created_at DESC, id DESC\)\s+WHERE deleted_at IS NULL AND customer_id IS NOT NULL/);
  assert.doesNotMatch(sql, /UPDATE\s+(?:tickets|ticket_comments)\b/i);

  // Existing admin-authored rows already satisfy the check, without disabling the immutable trigger.
  assert.match(sql, /ALTER TABLE ticket_comments ADD COLUMN customer_author_id uuid REFERENCES customer_accounts\(id\) ON DELETE RESTRICT;/);
  assert.doesNotMatch(sql, /ALTER TABLE ticket_comments\s+ADD COLUMN customer_author_id[^;]*\b(?:NOT NULL|DEFAULT)\b/i);
  assert.match(sql, /ALTER TABLE ticket_comments ALTER COLUMN administrator_id DROP NOT NULL/);
  assert.match(sql, /ADD CONSTRAINT ticket_comments_exactly_one_author\s+CHECK \(\(administrator_id IS NULL\) <> \(customer_author_id IS NULL\)\)/);
  assert.match(sql, /ticket_comments_by_customer_author ON ticket_comments \(customer_author_id\)\s+WHERE customer_author_id IS NOT NULL/);
  assert.doesNotMatch(sql, /DROP TRIGGER|DISABLE TRIGGER|DROP CONSTRAINT.*ticket_comments|DELETE FROM ticket_comments/i);
  // XOR allows (admin, NULL) and (NULL, customer), but forbids both NULL or both set.
  for (const [admin, customerAuthor, valid] of [[true, false, true], [false, true, true], [false, false, false], [true, true, false]]) {
    assert.equal((!admin) !== (!customerAuthor), valid);
  }
});

test('0004 appends separate, bounded attribution storage without altering predecessor schemas', async () => {
  const migrations = await loadMigrations();
  assert.deepEqual(migrations.map(({ name }) => name), [
    '0001_baseline.sql', '0002_campaigns_and_leads.sql',
    '0003_customer_identity.sql', '0004_shopify_attribution.sql',
  ]);
  assert.equal(migrations[0].checksum, '8170fbb5e0bb5baeae896844efa0ab5ea8ac94548522072dea12679e75e2b238');
  assert.deepEqual(pendingMigrations(migrations, migrations.slice(0, 3)), [migrations[3]]);
  const sql = migrations[3].sql;
  assert.doesNotMatch(sql, /\b(?:ALTER|DROP|TRUNCATE|UPDATE|DELETE FROM)\s+(?:TABLE\s+)?(?:leads|campaigns|tickets|ticket_comments|customer_accounts)\b/i);
  assert.match(sql, /CREATE TABLE attribution_leads \(/);
  assert.match(sql, /email = lower\(btrim\(email\)\)/);
  for (const field of ['source', 'medium', 'campaign']) {
    assert.match(sql, new RegExp(`${field} text NOT NULL CHECK \\(length\\(btrim\\(${field}\\)\\) BETWEEN 1 AND 200`));
  }
  assert.match(sql, /submitted_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /attribution_leads_match_idx ON attribution_leads \(email, submitted_at DESC, id DESC\)/);
  assert.match(sql, /attribution_leads_recent_idx ON attribution_leads \(submitted_at DESC, id DESC\)/);
  assert.match(sql, /attribution_leads_campaign_idx ON attribution_leads \(campaign, source, medium, id\)/);
  assert.match(sql, /attribution_leads_immutable BEFORE UPDATE OR DELETE/);

  assert.match(sql, /bucket_start timestamptz PRIMARY KEY CHECK \(bucket_start = date_trunc\('minute', bucket_start\)\)/);
  assert.match(sql, /submission_count integer NOT NULL CHECK \(submission_count BETWEEN 1 AND 60\)/);

  const receipt = sql.match(/CREATE TABLE shopify_order_receipts \(([\s\S]*?)\n\);/)?.[1];
  assert.ok(receipt);
  assert.doesNotMatch(receipt, /\b(?:email|payload|body|raw|revenue|total_price)\b/i);
  assert.match(receipt, /shopify_order_id bigint NOT NULL CHECK \(shopify_order_id > 0\)/);
  assert.match(receipt, /order_created_at timestamptz NOT NULL/);
  assert.match(receipt, /CONSTRAINT shopify_order_receipts_shop_order_unique UNIQUE \(shop_domain, shopify_order_id\)/);
  assert.match(receipt, /attribution_lead_id uuid REFERENCES attribution_leads\(id\) ON DELETE RESTRICT/);
  assert.match(receipt, /status text NOT NULL CHECK \(status IN \('matched', 'unattributed'\)\)/);
  assert.match(receipt, /status = 'matched' AND attribution_lead_id IS NOT NULL/);
  assert.match(receipt, /status = 'unattributed' AND attribution_lead_id IS NULL/);
  assert.match(sql, /shopify_order_receipts_recent_idx\s+ON shopify_order_receipts \(order_created_at DESC, id DESC\)/);
  assert.match(sql, /shopify_order_receipts_matched_lead_idx\s+ON shopify_order_receipts \(attribution_lead_id\) WHERE status = 'matched'/);
  assert.match(sql, /shopify_order_receipts_immutable BEFORE UPDATE OR DELETE/);
});

test('migration history is an immutable ordered prefix', async () => {
  const migrations = await loadMigrations();
  assert.deepEqual(pendingMigrations(migrations, []), migrations);
  assert.deepEqual(pendingMigrations(migrations, [{ name: migrations[0].name, checksum: migrations[0].checksum }]), migrations.slice(1));
  assert.deepEqual(pendingMigrations(migrations, migrations), []);
  assert.throws(() => pendingMigrations(migrations, [{ name: migrations[0].name, checksum: 'changed' }]));
  assert.throws(() => pendingMigrations(migrations, [{ name: '0000_other.sql', checksum: migrations[0].checksum }]));
  assert.throws(() => pendingMigrations(migrations, [{ name: migrations[0].name, checksum: migrations[0].checksum }, migrations[0]]));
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
