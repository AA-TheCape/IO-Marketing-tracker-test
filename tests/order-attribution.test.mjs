import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAttributionEmail } from '../src/lib/attribution-lead-validation.ts';

// Static SQL contract review: these checks do not claim a live PostgreSQL delivery.
const service = readFileSync(new URL('../src/lib/server/order-attribution.ts', import.meta.url), 'utf8');
const schema = readFileSync(new URL('../migrations/0004_shopify_attribution.sql', import.meta.url), 'utf8');

test('missing or unusable order email yields an explicit unattributed receipt', () => {
  for (const email of [undefined, null, '', 'bad', 'p@x.', 'p @x.com', 17]) {
    assert.equal(normalizeAttributionEmail(email), null);
  }
  assert.equal(normalizeAttributionEmail(' Person@Example.COM '), 'person@example.com');
  assert.match(service, /const email = normalizeAttributionEmail\(order\.email\)/);
  assert.match(service, /WHERE email = \$4/); // SQL NULL never matches a lead
  assert.match(service, /LEFT JOIN candidate ON true/); // insert even with zero candidates
  assert.match(service, /CASE WHEN candidate\.id IS NULL THEN 'unattributed' ELSE 'matched' END/);
  assert.match(schema, /status = 'unattributed' AND attribution_lead_id IS NULL/);
});

test('inclusive 30-day time boundaries and deterministic tied submissions', () => {
  assert.match(service, /submitted_at >= \$3::timestamptz - interval '720 hours'/);
  assert.match(service, /submitted_at <= \$3::timestamptz/);
  assert.match(service, /ORDER BY submitted_at DESC, id DESC\s+LIMIT 1/);
  // Both exact endpoints are eligible; one instant outside either endpoint is not.
  const orderTime = Date.parse('2025-04-01T00:00:00Z');
  const lower = orderTime - 30 * 24 * 60 * 60 * 1000;
  const eligible = (time) => time >= lower && time <= orderTime;
  assert.equal(eligible(lower), true);
  assert.equal(eligible(orderTime), true);
  assert.equal(eligible(lower - 1), false);
  assert.equal(eligible(orderTime + 1), false);
  assert.match(schema, /attribution_leads_match_idx ON attribution_leads \(email, submitted_at DESC, id DESC\)/);
});

test('duplicate and concurrent inserts preserve the first committed receipt', () => {
  assert.match(service, /withTransaction\(async \(client\) =>/);
  assert.match(service, /ON CONFLICT \(shop_domain, shopify_order_id\) DO NOTHING\s+RETURNING id/);
  assert.match(service, /return inserted\.rowCount === 1/);
  assert.match(schema, /CONSTRAINT shopify_order_receipts_shop_order_unique UNIQUE \(shop_domain, shopify_order_id\)/);
  assert.match(schema, /shopify_order_receipts_immutable BEFORE UPDATE OR DELETE/);
  const db = readFileSync(new URL('../src/lib/server/db.ts', import.meta.url), 'utf8');
  assert.match(db, /await client\.query\('BEGIN'\)/);
  assert.match(db, /await client\.query\('COMMIT'\)/);
  assert.match(db, /await client\.query\('ROLLBACK'\)/);
  assert.doesNotMatch(service, /ON CONFLICT[^\n]*DO UPDATE|UPDATE shopify_order_receipts/);
});

test('receipt writes only minimal identity, time, status and lead ID', () => {
  assert.match(service, /INSERT INTO shopify_order_receipts\s+\(shop_domain, shopify_order_id, order_created_at, status, attribution_lead_id\)/);
  assert.match(service, /\[order\.shopDomain, order\.orderId, order\.orderCreatedAt, email\]/);
  assert.doesNotMatch(service, /INSERT INTO shopify_order_receipts\s+\([^)]*(?:email|payload|body)/i);
  const receipt = schema.match(/CREATE TABLE shopify_order_receipts \(([\s\S]*?)\n\);/)?.[1];
  assert.ok(receipt);
  assert.doesNotMatch(receipt, /\b(?:email|payload|body|raw)\b/i);
});
