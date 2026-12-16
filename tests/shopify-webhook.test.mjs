import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SHOPIFY_MAX_BODY_BYTES, readShopifyBody, verifyShopifyHmac, validShopDomain, parseShopifyOrder } from '../src/lib/server/shopify-webhook.ts';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const secret = 'test-only-secret';
const signed = (body) => createHmac('sha256', secret).update(body).digest('base64');
const valid = { id: 12345, created_at: '2025-03-15T10:11:12-04:00', email: ' Person@Example.COM ' };

test('raw byte signature accepts original bytes and rejects forgery, re-encoding and malformed headers', () => {
  const body = Buffer.from(JSON.stringify(valid));
  const signature = signed(body);
  assert.equal(verifyShopifyHmac(body, signature, secret), true);
  for (const header of [null, '', 'bad', signature.slice(0, -1), signature + ' ', signed(Buffer.from('{}'))]) {
    assert.equal(verifyShopifyHmac(body, header, secret), false);
  }
  assert.equal(verifyShopifyHmac(Buffer.from(JSON.stringify({ ...valid, id: 12346 })), signature, secret), false);
  assert.equal(verifyShopifyHmac(Buffer.from(' ' + body), signature, secret), false);
});

test('stream length is capped without relying on Content-Length', async () => {
  const request = (data, headers) => new Request('https://example.test/hook', { method: 'POST', headers, body: data });
  const bytes = Buffer.alloc(SHOPIFY_MAX_BODY_BYTES, 0x61);
  assert.deepEqual(await readShopifyBody(request(bytes)), bytes);
  assert.equal(await readShopifyBody(request(Buffer.alloc(SHOPIFY_MAX_BODY_BYTES + 1))), null);
  assert.equal(await readShopifyBody(request(bytes, { 'content-length': String(SHOPIFY_MAX_BODY_BYTES + 1) })), null);
  // A stream with chunks that cross the cap cannot evade the limit.
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(bytes);
    controller.enqueue(new Uint8Array([1]));
    controller.close();
  } });
  assert.equal(await readShopifyBody(new Request('https://example.test/hook', { method: 'POST', body: stream, duplex: 'half' })), null);
});

test('shop domain is canonical and order ID must fit positive PostgreSQL bigint', () => {
  assert.equal(validShopDomain('test-shop.myshopify.com'), true);
  for (const shop of ['TEST.myshopify.com', 'test-.myshopify.com', 'test.myshopify.com.evil', 'https://test.myshopify.com',
    'test.myshopify.com ', '.myshopify.com', 'x'.repeat(250) + '.myshopify.com']) {
    assert.equal(validShopDomain(shop), false);
  }
  for (const id of [0, -1, 1.5, 9007199254740992, '0', '-1', '01', '1e3',
    '9223372036854775808', '9'.repeat(100), null]) assert.equal(parseShopifyOrder({ ...valid, id }), null);
  assert.equal(parseShopifyOrder({ ...valid, id: '9223372036854775807' })?.orderId, '9223372036854775807');
});

test('creation requires a real timezone-resolved calendar instant; unusable email is absent', () => {
  assert.equal(parseShopifyOrder(valid)?.orderCreatedAt, '2025-03-15T14:11:12.000000Z');
  assert.equal(parseShopifyOrder(valid)?.email, 'person@example.com');
  for (const created_at of [undefined, null, 123, '2025-03-15', '2025-03-15T10:11:12',
    '2025-02-30T10:11:12Z', '2025-01-01T24:00:00Z', '2025-01-01T00:00:00+15:00',
    '2025-01-01T00:00:00Z'.repeat(30)]) assert.equal(parseShopifyOrder({ ...valid, created_at }), null);
  for (const email of [undefined, null, 'not-an-email', 3, 'x'.repeat(500)]) {
    assert.equal(parseShopifyOrder({ ...valid, email })?.email, null);
  }
  assert.equal(parseShopifyOrder({ ...valid, id: 12, email: undefined })?.orderId, '12');
});

test('creation preserves fractional microseconds when resolving timezones', () => {
  for (const [created_at, expected] of [
    ['2026-01-31T00:00:00.000500Z', '2026-01-31T00:00:00.000500Z'],
    ['2026-01-30T19:00:00.000250-05:00', '2026-01-31T00:00:00.000250Z'],
    ['2026-02-01T01:00:00.123456+01:00', '2026-02-01T00:00:00.123456Z'],
    ['2026-01-31T00:00:00.1Z', '2026-01-31T00:00:00.100000Z'],
    ['9999-12-31T22:59:59.999999-01:00', '9999-12-31T23:59:59.999999Z'],
  ]) {
    assert.equal(parseShopifyOrder({ ...valid, created_at })?.orderCreatedAt, expected);
  }
});

test('creation rejects offset timestamps resolving past supported UTC year 9999', () => {
  for (const created_at of [
    '9999-12-31T23:00:00.000500-02:00',
    '9999-12-31T23:59:59.999999-00:01',
  ]) {
    assert.equal(parseShopifyOrder({ ...valid, created_at }), null);
  }
});

test('route gates processing on raw signature and exact topic/shop, returns identical private ack for duplicates', () => {
  const route = source('../src/app/api/webhooks/shopify/orders-create/route.ts');
  const config = source('../src/lib/server/shopify-config.ts');
  const positions = ['readShopifyBody(request)', 'verifyShopifyHmac(body', "request.headers.get('x-shopify-topic')", 'JSON.parse(body', 'parseShopifyOrder(payload)', 'recordShopifyOrderAttribution('].map(s => route.indexOf(s));
  assert.ok(positions.every((position, i) => position >= 0 && (i === 0 || position > positions[i - 1])));
  assert.match(route, /!== 'orders\/create'/);
  assert.match(route, /!validShopDomain\(deliveryShop\) \|\| deliveryShop !== shopDomain/);
  assert.match(route, /await recordShopifyOrderAttribution\(\{ shopDomain, \.\.\.order \}\)/);
  assert.match(route, /Response\.json\(\{ acknowledged: true \}, \{ status: 200, headers: noStore \}\)/);
  assert.doesNotMatch(route, /if \(.*recordShopifyOrderAttribution/); // duplicate boolean is intentionally ignored
  const matcher = source('../src/lib/server/order-attribution.ts');
  assert.match(matcher, /ON CONFLICT \(shop_domain, shopify_order_id\) DO NOTHING/);
  assert.doesNotMatch(route, /checkWriteOrigin|request\.headers\.get\('origin'\)|return.*(?:orderId|email|matched)/);
  assert.match(config, /import 'server-only'/);
  assert.match(config, /process\.env\.SHOPIFY_SHOP_DOMAIN/);
  assert.match(config, /process\.env\.SHOPIFY_WEBHOOK_SECRET/);
  assert.doesNotMatch(route + config, /NEXT_PUBLIC_/);
});
