export interface AttributionReportPage {
  page: number;
  pageSize: number;
}

/** Bounds both the number of rows returned and the maximum offset scanned. */
export function parseAttributionReportPage(params: URLSearchParams):
  | { ok: true; value: AttributionReportPage }
  | { ok: false; fieldErrors: Record<string, string[]> } {
  const fieldErrors: Record<string, string[]> = {};
  for (const key of params.keys()) {
    if (key !== "page" && key !== "pageSize") fieldErrors[key] = ["Unknown parameter"];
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
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, value: { page, pageSize } };
}
