import 'server-only';

import { normalizeAttributionEmail } from '../attribution-lead-validation';
import { withTransaction } from './db';

/** Only call after verifying the Shopify delivery and validating the shop, ID and timestamp.
 * orderId is a positive decimal bigint string (not a JS number, which can lose precision).
 * orderCreatedAt is a validated UTC ISO string with six fractional digits, preserving
 * microseconds for PostgreSQL timestamptz. Email is optional and never persisted.
 */
export type VerifiedShopifyOrder = Readonly<{
  shopDomain: string;
  orderId: string;
  orderCreatedAt: string;
  email?: unknown;
}>;

/** True only when this delivery committed the first decision; false for a prior receipt.
 * No duplicate delivery can revise the committed outcome, even if its email or time differs.
 */
export async function recordShopifyOrderAttribution(order: VerifiedShopifyOrder): Promise<boolean> {
  const email = normalizeAttributionEmail(order.email);
  return withTransaction(async (client) => {
    // A single statement selects the eligible lead and inserts the final outcome.
    // 720 hours is an exact 30-day interval across DST changes. The unique key's
    // conflict wait serializes concurrent attempts; DO NOTHING never revises a winner.
    const inserted = await client.query(`WITH candidate AS (
      SELECT id FROM attribution_leads
      WHERE email = $4
        AND submitted_at >= $3::timestamptz - interval '720 hours'
        AND submitted_at <= $3::timestamptz
      ORDER BY submitted_at DESC, id DESC
      LIMIT 1
    )
    INSERT INTO shopify_order_receipts
      (shop_domain, shopify_order_id, order_created_at, status, attribution_lead_id)
    SELECT $1, $2::bigint, $3::timestamptz,
      CASE WHEN candidate.id IS NULL THEN 'unattributed' ELSE 'matched' END,
      candidate.id
    FROM (SELECT 1) AS one LEFT JOIN candidate ON true
    ON CONFLICT (shop_domain, shopify_order_id) DO NOTHING
    RETURNING id`, [order.shopDomain, order.orderId, order.orderCreatedAt, email]);
    return inserted.rowCount === 1;
  });
}
