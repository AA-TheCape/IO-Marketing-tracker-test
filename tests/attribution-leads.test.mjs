import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ATTRIBUTION_LEAD_MAX_BYTES, normalizeAttributionEmail, validateAttributionLead } from '../src/lib/attribution-lead-validation.ts';
import { canonicalOrigin, sameWriteOrigin } from '../src/lib/server/origin.ts';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const valid = { email: '  Person@Example.COM  ', source: ' search ', medium: ' cpc ', campaign: ' spring ' };

test('intake normalizes email and URL dimensions without accepting extra fields', () => {
  assert.deepEqual(validateAttributionLead(valid), { ok: true, value: {
    email: 'person@example.com', source: 'search', medium: 'cpc', campaign: 'spring',
  } });
  assert.equal(normalizeAttributionEmail(' PERSON@EXAMPLE.COM '), 'person@example.com');
  for (const value of [null, [], {}, { ...valid, id: 'user-supplied' },
    { ...valid, submitted_at: '2020-01-01' }, { ...valid, source: 42 }]) {
    assert.deepEqual(validateAttributionLead(value), { ok: false });
  }
});

test('intake rejects malformed and oversized inputs at field and byte boundaries', () => {
  for (const email of ['missing-at', 'p@x.', 'p@x.\ncom', 'p@x.com\0', 'p @x.com',
    'p@x.' + 'z'.repeat(320), 10, null]) {
    assert.equal(validateAttributionLead({ ...valid, email }).ok, false);
  }
  for (const field of ['source', 'medium', 'campaign']) {
    for (const value of ['', '  ', 'x'.repeat(201), 'x\0y', 'x\ny', null, []]) {
      assert.equal(validateAttributionLead({ ...valid, [field]: value }).ok, false, field);
    }
    assert.equal(validateAttributionLead({ ...valid, [field]: 'x'.repeat(200) }).ok, true);
  }
  assert.ok(ATTRIBUTION_LEAD_MAX_BYTES >= Buffer.byteLength(JSON.stringify({
    email: 'p@x.com', source: 'x'.repeat(200), medium: 'x'.repeat(200), campaign: 'x'.repeat(200),
  })));
  const route = source('../src/app/api/attribution-leads/route.ts');
  const body = source('../src/lib/server/campaign-http.ts');
  assert.match(route, /campaignBody\(request, ATTRIBUTION_LEAD_MAX_BYTES\)/);
  assert.match(body, /size \+= value\.byteLength/);
  assert.match(body, /if \(size > maxBytes\)/);
  assert.match(body, /reader\.cancel\(\)/);
  assert.match(body, /JSON\.parse/);
});

test('canonical Origin required before parsing or writing; public response is acknowledgment-only', () => {
  const expected = canonicalOrigin('https://tracker.example.com');
  assert.equal(sameWriteOrigin(expected, expected), true);
  for (const origin of [null, 'https://evil.example', 'http://tracker.example.com',
    'https://tracker.example.com/', 'null']) assert.equal(sameWriteOrigin(origin, expected), false);
  const route = source('../src/app/api/attribution-leads/route.ts');
  assert.ok(route.indexOf('checkWriteOrigin(request)') < route.indexOf('campaignBody(request')));
  assert.ok(route.indexOf('campaignBody(request') < route.indexOf('admitAttributionLead(parsed.value)'));
  assert.match(route, /if \(!parsed\.ok\) return campaignError/);
  assert.match(route, /if \(!admitted\) return Response\.json\(\{ error: \{ code: 'RATE_LIMITED'/);
  assert.match(route, /status: 429/);
  assert.match(route, /Response\.json\(\{ acknowledged: true \}/);
  assert.doesNotMatch(route, /export (?:async )?function (?:GET|PUT|PATCH|DELETE)/);
  assert.doesNotMatch(route, /return .*parsed\.value/);
});

test('bucket cap is a conditional conflict update inside the lead transaction with bounded cleanup', () => {
  const service = source('../src/lib/server/attribution-leads.ts');
  assert.match(service, /withTransaction\(async \(client\) =>/);
  assert.match(service, /DELETE FROM attribution_submission_buckets[\s\S]*?LIMIT 32 FOR UPDATE SKIP LOCKED/);
  assert.match(service, /VALUES \(date_trunc\('minute', now\(\)\), 1\)/);
  assert.match(service, /ON CONFLICT \(bucket_start\) DO UPDATE[\s\S]*?submission_count < 60[\s\S]*?RETURNING submission_count/);
  assert.ok(service.indexOf('RETURNING submission_count') < service.indexOf('if (admitted.rowCount !== 1) return false'));
  assert.ok(service.indexOf('if (admitted.rowCount !== 1) return false') < service.indexOf('INSERT INTO attribution_leads'));
  assert.match(service, /VALUES \(\$1, \$2, \$3, \$4\)/);
  assert.doesNotMatch(service, /RETURNING (?:id|email|submitted_at)/);
  const transaction = source('../src/lib/server/db.ts');
  assert.match(transaction, /await client\.query\('BEGIN'\)/);
  assert.match(transaction, /await client\.query\('COMMIT'\)/);
  assert.match(transaction, /catch \(error\) \{[\s\S]*?await client\.query\('ROLLBACK'\)/);
});
