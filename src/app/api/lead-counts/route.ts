import { guardRead } from "@/lib/server/auth";
import { campaignSuccess as apiSuccess } from "@/lib/server/campaign-http";
import { leadCounts } from "@/lib/server/leads";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  return apiSuccess(await leadCounts());
}
