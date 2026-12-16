"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth-provider";
import type { ApiResponse } from "@/lib/contracts";

const PAGE_SIZE = 20;
const MAX_PAGE = 10000;

type CapturedLead = { id: string; campaign: string; source: string; medium: string; submittedAt: string };
type OrderOutcome = { id: string; shopDomain: string; shopifyOrderId: string; orderCreatedAt: string;
  status: "matched" | "unattributed"; attributionLeadId: string | null; campaign: string | null };
type CampaignCount = { campaign: string; placedOrderCount: number };

function ReportSection<T>({ title, endpoint, empty, headers, renderRow }: {
  title: string; endpoint: string; empty: string; headers: string[];
  renderRow: (row: T) => ReactNode;
}) {
  const { protectedFetch } = useAuth();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRows([]);
    setError(false);
    void (async () => {
      try {
        const response = await protectedFetch(`${endpoint}?page=${page}&pageSize=${PAGE_SIZE}`);
        if (!response.ok) throw new Error("Report unavailable");
        const body: ApiResponse<T[]> = await response.json();
        if (!("data" in body) || !Array.isArray(body.data)) throw new Error("Invalid report");
        if (active) setRows(body.data);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [endpoint, page, revision, protectedFetch]);

  return <section className="attribution-report" aria-label={title}>
    <h2>{title}</h2>
    {loading ? <p role="status">Loading {title.toLowerCase()}…</p> : error ?
      <div role="alert">Could not load {title.toLowerCase()}. <button type="button" onClick={() => setRevision(n => n + 1)}>Retry {title.toLowerCase()}</button></div> :
      rows.length === 0 ? <p>{empty}</p> : <div className="attribution-table"><table>
        <thead><tr>{headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
        <tbody>{rows.map(renderRow)}</tbody>
      </table></div>}
    <nav aria-label={`${title} pages`} className="lead-actions">
      <button type="button" disabled={loading || error || page <= 1} onClick={() => setPage(n => n - 1)}>Previous {title.toLowerCase()}</button>
      <span>Page {page} · up to {PAGE_SIZE} per page</span>
      <button type="button" disabled={loading || error || rows.length < PAGE_SIZE || page >= MAX_PAGE} onClick={() => setPage(n => n + 1)}>Next {title.toLowerCase()}</button>
    </nav>
  </section>;
}

export default function AttributionPage() {
  return <main aria-labelledby="attribution-title">
    <h1 id="attribution-title">Shopify placed-order attribution</h1>
    <p>Read-only first-party captured leads and Shopify order outcomes. This is separate from the manually managed <Link href="/leads">Leads</Link> list.</p>
    <ReportSection<CapturedLead> title="Captured leads" endpoint="/api/admin/attribution/leads"
      empty="No captured leads on this page." headers={["Submitted", "Campaign", "Source", "Medium"]}
      renderRow={row => <tr key={row.id}><td>{row.submittedAt}</td><td>{row.campaign}</td><td>{row.source}</td><td>{row.medium}</td></tr>} />
    <ReportSection<OrderOutcome> title="Shopify order outcomes" endpoint="/api/admin/attribution/orders"
      empty="No Shopify order outcomes on this page." headers={["Order ID", "Shop", "Created", "Attribution status", "Campaign"]}
      renderRow={row => <tr key={row.id}><td>{row.shopifyOrderId}</td><td>{row.shopDomain}</td><td>{row.orderCreatedAt}</td>
        <td>{row.status === "matched" ? "Matched" : "Unattributed"}</td><td>{row.status === "matched" ? row.campaign : "—"}</td></tr>} />
    <p>Placed-order counts include orders later cancelled or refunded. They are not paid-order counts or revenue. Only matched orders are counted.</p>
    <ReportSection<CampaignCount> title="Campaign placed-order counts" endpoint="/api/admin/attribution/campaign-counts"
      empty="No matched placed orders on this page." headers={["Campaign", "Placed-order count"]}
      renderRow={row => <tr key={row.campaign}><th scope="row">{row.campaign}</th><td>{row.placedOrderCount}</td></tr>} />
  </main>;
}
