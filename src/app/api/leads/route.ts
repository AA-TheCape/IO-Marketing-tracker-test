import { guardRead, guardWrite } from "@/lib/server/auth";
import { campaignBody as readJsonBody, campaignError as apiError, campaignSuccess as apiSuccess } from "@/lib/server/campaign-http";
import { createLead, listLeads } from "@/lib/server/leads";
import { isMissingLeadCampaign, LEAD_JSON_MAX_BYTES, validateLead } from "@/lib/lead-validation";
import { parseLeadListQuery } from "@/lib/lead-discovery";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  const parsed = parseLeadListQuery(new URL(request.url).searchParams);
  if (!parsed.ok) return apiError("VALIDATION_ERROR", "Invalid lead query", 400, parsed.fieldErrors);
  return apiSuccess(await listLeads(parsed.value));
}

export async function POST(request: Request) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const body = await readJsonBody(request, LEAD_JSON_MAX_BYTES);
  if (!body.ok) return body.response;
  const parsed = validateLead(body.value);
  if (!parsed.ok) return apiError("VALIDATION_ERROR", "Invalid lead", 400, parsed.fieldErrors);
  try {
    return apiSuccess(await createLead(parsed.value), 201);
  } catch (error) {
    if (isMissingLeadCampaign(error)) return apiError("NOT_FOUND", "Campaign not found", 404, { campaignId: ["Campaign does not exist"] });
    throw error;
  }
}
