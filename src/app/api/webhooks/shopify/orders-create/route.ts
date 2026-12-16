import { getShopifyWebhookConfig } from '@/lib/server/shopify-config';
import { recordShopifyOrderAttribution } from '@/lib/server/order-attribution';
import { parseShopifyOrder, readShopifyBody, validShopDomain, verifyShopifyHmac } from '@/lib/server/shopify-webhook';

export const runtime = 'nodejs';

const noStore = { 'Cache-Control': 'no-store' };
const reject = () => new Response(null, { status: 400, headers: noStore });

export async function POST(request: Request) {
  const { shopDomain, secret } = getShopifyWebhookConfig();
  const body = await readShopifyBody(request);
  if (body === null) return reject();
  // Authentication precedes JSON parsing and all attribution processing.
  if (!verifyShopifyHmac(body, request.headers.get('x-shopify-hmac-sha256'), secret)) return reject();
  const deliveryShop = request.headers.get('x-shopify-shop-domain');
  if (request.headers.get('x-shopify-topic') !== 'orders/create' ||
      !validShopDomain(deliveryShop) || deliveryShop !== shopDomain) return reject();
  let payload: unknown;
  try {
    payload = JSON.parse(body.toString('utf8')) as unknown;
  } catch {
    return reject();
  }
  const order = parseShopifyOrder(payload);
  if (!order) return reject();
  await recordShopifyOrderAttribution({ shopDomain, ...order });
  // Identical response for first and repeated deliveries; no order data or decision.
  return Response.json({ acknowledged: true }, { status: 200, headers: noStore });
}
