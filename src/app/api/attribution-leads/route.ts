import { checkWriteOrigin } from '@/lib/server/auth';
import { campaignBody, campaignError } from '@/lib/server/campaign-http';
import { ATTRIBUTION_LEAD_MAX_BYTES, validateAttributionLead } from '@/lib/attribution-lead-validation';
import { admitAttributionLead } from '@/lib/server/attribution-leads';

export const runtime = 'nodejs';

// No GET or administrator CRUD on this public endpoint.
export async function POST(request: Request) {
  const rejected = checkWriteOrigin(request);
  if (rejected) return rejected;
  const body = await campaignBody(request, ATTRIBUTION_LEAD_MAX_BYTES);
  if (!body.ok) return body.response;
  const parsed = validateAttributionLead(body.value);
  if (!parsed.ok) return campaignError('VALIDATION_ERROR', 'Invalid submission', 400);
  const admitted = await admitAttributionLead(parsed.value);
  if (!admitted) return Response.json({ error: { code: 'RATE_LIMITED', message: 'Try again later' } },
    { status: 429, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ acknowledged: true }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
}
