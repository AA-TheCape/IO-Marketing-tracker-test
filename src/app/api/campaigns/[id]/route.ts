import { guardRead, guardWrite } from "@/lib/server/auth";
import { campaignBody, campaignError, campaignSuccess } from "@/lib/server/campaign-http";
import { deleteCampaign, getCampaign, updateCampaign } from "@/lib/server/campaigns";
import { CAMPAIGN_JSON_MAX_BYTES, isCampaignLeadsConflict, isUUID, validateCampaign } from "@/lib/campaign-validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function campaignId(context: Context) {
  const { id } = await context.params;
  return isUUID(id) ? id : null;
}

export async function GET(request: Request, context: Context) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  const id = await campaignId(context);
  if (!id) return campaignError("VALIDATION_ERROR", "Invalid campaign ID", 400, { id: ["Must be a UUID"] });
  const record = await getCampaign(id);
  return record ? campaignSuccess(record) : campaignError("NOT_FOUND", "Campaign not found", 404);
}

export async function PATCH(request: Request, context: Context) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const id = await campaignId(context);
  if (!id) return campaignError("VALIDATION_ERROR", "Invalid campaign ID", 400, { id: ["Must be a UUID"] });
  const body = await campaignBody(request, CAMPAIGN_JSON_MAX_BYTES);
  if (!body.ok) return body.response;
  const parsed = validateCampaign(body.value, true);
  if (!parsed.ok) return campaignError("VALIDATION_ERROR", "Invalid campaign", 400, parsed.fieldErrors);
  const record = await updateCampaign(id, parsed.value);
  return record ? campaignSuccess(record) : campaignError("NOT_FOUND", "Campaign not found", 404);
}

export async function DELETE(request: Request, context: Context) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const id = await campaignId(context);
  if (!id) return campaignError("VALIDATION_ERROR", "Invalid campaign ID", 400, { id: ["Must be a UUID"] });
  try {
    const deleted = await deleteCampaign(id);
    return deleted ? campaignSuccess({ id }) : campaignError("NOT_FOUND", "Campaign not found", 404);
  } catch (error) {
    // FK enforcement is atomic, including concurrent lead inserts; never cascade or swallow other DB errors.
    if (isCampaignLeadsConflict(error)) {
      return campaignError("CONFLICT", "Remove or reassign associated leads before deleting this campaign", 409);
    }
    throw error;
  }
}
