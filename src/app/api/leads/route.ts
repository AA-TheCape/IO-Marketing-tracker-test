import { guardRead, guardWrite } from "@/lib/server/auth";
import { campaignBody as readJsonBody, campaignError as apiError, campaignSuccess as apiSuccess } from "@/lib/server/campaign-http";
import { createLead, listLeads } from "@/lib/server/leads";
import { isMissingLeadCampaign, leadPage, validateLead } from "@/lib/lead-validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  const url = new URL(request.url);
  const pages = url.searchParams.getAll("page");
  const page = pages.length <= 1 ? leadPage(pages[0] ?? null) : null;
  if (page === null) return apiError("VALIDATION_ERROR", "Invalid page", 400, { page: ["Must be an integer from 1 to 10000"] });
  return apiSuccess(await listLeads(page));
}

export async function POST(request: Request) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const body = await readJsonBody(request);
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
