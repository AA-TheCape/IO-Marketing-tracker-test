import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseAttributionReportPage } from '../src/lib/attribution-report-query.ts';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const report = source('../src/lib/server/attribution-report.ts');
const parse = text => parseAttributionReportPage(new URLSearchParams(text));

test('page and pageSize have finite defaults and strict bounds before database access', () => {
  assert.deepEqual(parse(''), { ok: true, value: { page: 1, pageSize: 50 } });
  assert.deepEqual(parse('page=10000&pageSize=100'), { ok: true, value: { page: 10000, pageSize: 100 } });
  for (const invalid of ['page=0', 'page=10001', 'page=-1', 'page=01', 'page=1.1',
    'page=99999999999999999999', 'pageSize=0', 'pageSize=101', 'pageSize=01',
    'page=1&page=2', 'pageSize=1&pageSize=2', 'campaign=anything']) {
    assert.equal(parse(invalid).ok, false, invalid);
  }
});

test('all three reporting routes reject unauthenticated reads before parsing or querying', () => {
  const auth = source('../src/lib/server/auth.ts');
  assert.match(auth, /export async function guardRead\(request: Request\)[\s\S]*?if \(!administrator\) return \{ ok: false, response: authError\("UNAUTHENTICATED", "Sign in required", 401\) \}/);
  for (const [route, fn] of [['leads', 'attributionLeadReport'], ['orders', 'attributionOrderReport'],
    ['campaign-counts', 'campaignPlacedOrderCounts']]) {
    const code = source(`../src/app/api/admin/attribution/${route}/route.ts`);
    assert.match(code, /const guard = await guardRead\(request\);\s*if \(!guard\.ok\) return guard\.response;\s*const parsed = parseAttributionReportPage/);
    assert.match(code, /if \(!parsed\.ok\) return campaignError\("VALIDATION_ERROR", "Invalid attribution report query", 400, parsed\.fieldErrors\)/);
    assert.ok(code.indexOf('if (!parsed.ok)') < code.indexOf(`await ${fn}(parsed.value)`));
  }
});

test('lead and order pages bind limits and offsets, sort with unique IDs, and return allowlisted fields', () => {
  assert.match(report, /return \[pageSize, \(page - 1\) \* pageSize\]/);
  assert.match(report, /SELECT id, campaign, source, medium, submitted_at FROM attribution_leads\s+ORDER BY submitted_at DESC, id DESC LIMIT \$1 OFFSET \$2/);
  assert.match(report, /SELECT r\.id, r\.shop_domain, r\.shopify_order_id, r\.order_created_at,\s+r\.status, r\.attribution_lead_id, l\.campaign[\s\S]*?ORDER BY r\.order_created_at DESC, r\.id DESC LIMIT \$1 OFFSET \$2/);
  assert.match(report, /status: row\.status,\s+attributionLeadId: row\.attribution_lead_id, campaign: row\.campaign/);
  assert.doesNotMatch(report, /SELECT \*|r\.email|l\.email|AS revenue|payment_status/i);
});

test('campaign aggregate counts only matched placed receipts, bounded and ordered by campaign tie-break', () => {
  assert.match(report, /SELECT l\.campaign, count\(\*\) AS placed_order_count\s+FROM shopify_order_receipts r\s+JOIN attribution_leads l ON l\.id = r\.attribution_lead_id\s+WHERE r\.status = 'matched'\s+GROUP BY l\.campaign\s+ORDER BY placed_order_count DESC, l\.campaign ASC LIMIT \$1 OFFSET \$2/);
  assert.match(report, /Number\.isSafeInteger\(count\)/);
  assert.match(report, /return \{ campaign: row\.campaign, placedOrderCount: count \}/);
  const schema = source('../migrations/0004_shopify_attribution.sql');
  assert.match(schema, /status = 'unattributed' AND attribution_lead_id IS NULL/);
  assert.match(schema, /shopify_order_receipts_shop_order_unique UNIQUE \(shop_domain, shopify_order_id\)/);
});
