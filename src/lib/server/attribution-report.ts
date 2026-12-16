import "server-only";

import type { AttributionReportPage } from "../attribution-report-query";
import { query } from "./db";

function pagination({ page, pageSize }: AttributionReportPage): [number, number] {
  return [pageSize, (page - 1) * pageSize];
}

/** Only public-submission metadata, never the matching email. */
export async function attributionLeadReport(page: AttributionReportPage) {
  const result = await query<{
    id: string; campaign: string; source: string; medium: string; submitted_at: Date;
  }>(`SELECT id, campaign, source, medium, submitted_at FROM attribution_leads
      ORDER BY submitted_at DESC, id DESC LIMIT $1 OFFSET $2`, pagination(page));
  return result.rows.map(row => ({
    id: row.id, campaign: row.campaign, source: row.source, medium: row.medium,
    submittedAt: row.submitted_at.toISOString(),
  }));
}

/** An unmatched order is included with an explicit status and null lead/campaign. */
export async function attributionOrderReport(page: AttributionReportPage) {
  const result = await query<{
    id: string; shop_domain: string; shopify_order_id: string; order_created_at: Date;
    status: "matched" | "unattributed"; attribution_lead_id: string | null; campaign: string | null;
  }>(`SELECT r.id, r.shop_domain, r.shopify_order_id, r.order_created_at,
        r.status, r.attribution_lead_id, l.campaign
      FROM shopify_order_receipts r
      LEFT JOIN attribution_leads l ON l.id = r.attribution_lead_id
      ORDER BY r.order_created_at DESC, r.id DESC LIMIT $1 OFFSET $2`, pagination(page));
  return result.rows.map(row => ({
    id: row.id, shopDomain: row.shop_domain, shopifyOrderId: row.shopify_order_id,
    orderCreatedAt: row.order_created_at.toISOString(), status: row.status,
    attributionLeadId: row.attribution_lead_id, campaign: row.campaign,
  }));
}

/** Counts are placed orders only: never payments, refunds, revenue, or lead counts. */
export async function campaignPlacedOrderCounts(page: AttributionReportPage) {
  const result = await query<{ campaign: string; placed_order_count: string }>(
    `SELECT l.campaign, count(*) AS placed_order_count
     FROM shopify_order_receipts r
     JOIN attribution_leads l ON l.id = r.attribution_lead_id
     WHERE r.status = 'matched'
     GROUP BY l.campaign
     ORDER BY placed_order_count DESC, l.campaign ASC LIMIT $1 OFFSET $2`, pagination(page),
  );
  return result.rows.map(row => {
    const count = Number(row.placed_order_count);
    if (!Number.isSafeInteger(count)) throw new Error("Placed-order count exceeds JSON safe integer range");
    return { campaign: row.campaign, placedOrderCount: count };
  });
}
