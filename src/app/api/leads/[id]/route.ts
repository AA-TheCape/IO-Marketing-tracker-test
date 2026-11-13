import { guardRead, guardWrite } from "@/lib/server/auth";
import { campaignBody as readJsonBody, campaignError as apiError, campaignSuccess as apiSuccess } from "@/lib/server/campaign-http";
import { deleteLead, getLead, updateLead } from "@/lib/server/leads";
import { isMissingLeadCampaign, LEAD_JSON_MAX_BYTES, validateLead } from "@/lib/lead-validation";
import { isUUID } from "@/lib/campaign-validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function leadId(context: Context) {
  const { id } = await context.params;
  return isUUID(id) ? id : null;
}

export async function GET(request: Request, context: Context) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  const id = await leadId(context);
  if (!id) return apiError("VALIDATION_ERROR", "Invalid lead ID", 400, { id: ["Must be a UUID"] });
  const record = await getLead(id);
  return record ? apiSuccess(record) : apiError("NOT_FOUND", "Lead not found", 404);
}

export async function PATCH(request: Request, context: Context) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const id = await leadId(context);
  if (!id) return apiError("VALIDATION_ERROR", "Invalid lead ID", 400, { id: ["Must be a UUID"] });
  const body = await readJsonBody(request, LEAD_JSON_MAX_BYTES);
  if (!body.ok) return body.response;
  const parsed = validateLead(body.value, true);
  if (!parsed.ok) return apiError("VALIDATION_ERROR", "Invalid lead", 400, parsed.fieldErrors);
  try {
    const record = await updateLead(id, parsed.value);
    return record ? apiSuccess(record) : apiError("NOT_FOUND", "Lead not found", 404);
  } catch (error) {
    if (isMissingLeadCampaign(error)) return apiError("NOT_FOUND", "Campaign not found", 404, { campaignId: ["Campaign does not exist"] });
    throw error;
  }
}

export async function DELETE(request: Request, context: Context) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const id = await leadId(context);
  if (!id) return apiError("VALIDATION_ERROR", "Invalid lead ID", 400, { id: ["Must be a UUID"] });
  const deleted = await deleteLead(id);
  return deleted ? apiSuccess({ id }) : apiError("NOT_FOUND", "Lead not found", 404);
}
