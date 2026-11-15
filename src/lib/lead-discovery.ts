import { LEAD_STATUSES, type LeadStatus } from "./contracts.ts";
import { isUUID } from "./campaign-validation.ts";

export interface LeadListQuery {
  page: number;
  pageSize: number;
  search?: string;
  campaignId?: string;
  status?: LeadStatus;
}

type Parsed = { ok: true; value: LeadListQuery } | { ok: false; fieldErrors: Record<string, string[]> };

/** Reject duplicate or unknown parameters rather than silently ignoring conflicting filters. */
export function parseLeadListQuery(params: URLSearchParams): Parsed {
  const fieldErrors: Record<string, string[]> = {};
  const allowed = ["page", "pageSize", "search", "campaignId", "status"];
  for (const key of params.keys()) {
    if (!allowed.includes(key)) fieldErrors[key] = ["Unknown parameter"];
    else if (params.getAll(key).length !== 1) fieldErrors[key] = ["Provide only one value"];
  }
  const integer = (key: string, fallback: number, max: number) => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > max) {
      fieldErrors[key] = [`Must be an integer from 1 to ${max}`];
      return fallback;
    }
    return Number(raw);
  };
  const page = integer("page", 1, 10000);
  const pageSize = integer("pageSize", 50, 100);
  const rawSearch = params.get("search");
  const search = rawSearch?.trim();
  if (rawSearch !== null && (!search || Array.from(search).length > 100)) {
    fieldErrors.search = ["Must be 1 to 100 characters"];
  } else if (search?.includes("\0")) {
    fieldErrors.search = ["Must not contain NUL"];
  }
  const campaignId = params.get("campaignId");
  if (campaignId !== null && !isUUID(campaignId)) fieldErrors.campaignId = ["Must be a campaign UUID"];
  const rawStatus = params.get("status");
  if (rawStatus !== null && !LEAD_STATUSES.some((status) => status === rawStatus)) {
    fieldErrors.status = ["Must be New, Contacted, Qualified, Converted, or Lost"];
  }
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };
  return { ok: true, value: {
    page, pageSize,
    ...(search && { search }),
    ...(campaignId !== null && { campaignId }),
    ...(rawStatus !== null && { status: rawStatus as LeadStatus }),
  } };
}

/** Escape LIKE metacharacters so user input is a literal substring, not a pattern. */
export function searchPattern(term: string): string {
  return `%${term.toLowerCase().replace(/[!%_]/g, (character) => `!${character}`)}%`;
}

export function buildLeadListQuery(options: LeadListQuery): { text: string; values: unknown[] } {
  const values: unknown[] = [];
  const where: string[] = [];
  if (options.search !== undefined) {
    values.push(searchPattern(options.search));
    const placeholder = `$${values.length}`;
    where.push(`(lower(name) LIKE ${placeholder} ESCAPE '!' OR lower(email) LIKE ${placeholder} ESCAPE '!' OR lower(source) LIKE ${placeholder} ESCAPE '!')`);
  }
  if (options.campaignId !== undefined) {
    values.push(options.campaignId);
    where.push(`campaign_id = $${values.length}::uuid`);
  }
  if (options.status !== undefined) {
    values.push(options.status);
    where.push(`status = $${values.length}`);
  }
  values.push(options.pageSize, (options.page - 1) * options.pageSize);
  return {
    text: `SELECT id, campaign_id, name, email, source, notes, status FROM leads${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  };
}
