import 'server-only';

import { validShopDomain } from './shopify-webhook';

/** Webhook settings are server-side only; never expose the signing secret in a response. */
export function getShopifyWebhookConfig(): Readonly<{ shopDomain: string; secret: string }> {
  const shopDomain = process.env.SHOPIFY_SHOP_DOMAIN;
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!validShopDomain(shopDomain)) throw new Error('Invalid SHOPIFY_SHOP_DOMAIN');
  if (!secret || !secret.trim()) throw new Error('Missing SHOPIFY_WEBHOOK_SECRET');
  return { shopDomain, secret };
}
