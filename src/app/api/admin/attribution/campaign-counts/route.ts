import { guardRead } from "@/lib/server/auth";
import { campaignError, campaignSuccess } from "@/lib/server/campaign-http";
import { parseAttributionReportPage } from "@/lib/attribution-report-query";
import { campaignPlacedOrderCounts } from "@/lib/server/attribution-report";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  const parsed = parseAttributionReportPage(new URL(request.url).searchParams);
  if (!parsed.ok) return campaignError("VALIDATION_ERROR", "Invalid attribution report query", 400, parsed.fieldErrors);
  return campaignSuccess(await campaignPlacedOrderCounts(parsed.value));
}
