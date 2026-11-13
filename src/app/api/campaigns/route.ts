import { guardRead, guardWrite } from "@/lib/server/auth";
import { campaignBody, campaignError, campaignSuccess } from "@/lib/server/campaign-http";
import { createCampaign, listCampaigns } from "@/lib/server/campaigns";
import { validateCampaign } from "@/lib/campaign-validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  return campaignSuccess(await listCampaigns());
}

export async function POST(request: Request) {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const body = await campaignBody(request);
  if (!body.ok) return body.response;
  const parsed = validateCampaign(body.value);
  if (!parsed.ok) return campaignError("VALIDATION_ERROR", "Invalid campaign", 400, parsed.fieldErrors);
  return campaignSuccess(await createCampaign(parsed.value), 201);
}
