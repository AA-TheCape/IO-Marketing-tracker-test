import { LEAD_STATUSES, type ApiError, type Campaign, type LeadCount, type LeadStatus } from "./contracts";

export const LEAD_PAGE_SIZE = 25;
export const LEAD_MAX_PAGE = 10000;

export function leadListUrl(filters: { search: string; campaignId: string; status: string; page: number }): string {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(LEAD_PAGE_SIZE) });
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.campaignId) params.set("campaignId", filters.campaignId);
  if (filters.status) params.set("status", filters.status);
  return `/api/leads?${params.toString()}`;
}

export function leadFailure(status: number, body: ApiError | null): { message: string; fieldErrors: Record<string, string[]> } {
  if (status === 401 || body?.error.code === "UNAUTHENTICATED")
    return { message: "Your session has expired. Sign in again to manage leads.", fieldErrors: {} };
  if (status === 403 || body?.error.code === "FORBIDDEN")
    return { message: "You are not authorized to manage leads.", fieldErrors: {} };
  if (status === 400 && body?.error.code === "VALIDATION_ERROR")
    return { message: body.error.message || "Check the lead fields and try again.", fieldErrors: body.error.fieldErrors ?? {} };
  if (status === 404) return { message: body?.error.fieldErrors?.campaignId ? "Campaign not found. Choose an existing campaign and try again." : "Lead not found. Refresh the list and try again.", fieldErrors: body?.error.fieldErrors ?? {} };
  return { message: "Could not complete the lead request. Please try again.", fieldErrors: {} };
}

/** Count API is unfiltered and returns only nonzero combinations. Fill in zero cells for display. */
export function countRows(campaigns: Campaign[], counts: LeadCount[]): { campaignId: string; name: string; values: Record<LeadStatus, number> }[] {
  const names = new Map(campaigns.map((campaign) => [campaign.id, campaign.name]));
  const ids = new Set([...names.keys(), ...counts.map((count) => count.campaignId)]);
  return [...ids].map((campaignId) => {
    const values = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>;
    for (const item of counts) if (item.campaignId === campaignId) values[item.status] = item.count;
    return { campaignId, name: names.get(campaignId) ?? `Campaign ${campaignId}`, values };
  });
}
