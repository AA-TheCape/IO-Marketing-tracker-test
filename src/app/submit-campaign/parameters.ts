import type { AttributionLeadInput } from '@/lib/attribution-lead-validation';

type Dimensions = Pick<AttributionLeadInput, 'source' | 'medium' | 'campaign'>;

// Reject ambiguous, oversized or control-containing URL values rather than silently
// truncating them into a different campaign. Empty fields remain editable on the form.
export function boundedCampaignParameters(params: Record<string, string | string[] | undefined>): Dimensions {
  function bound(value: string | string[] | undefined): string {
    if (typeof value !== 'string' || value.length > 200) return '';
    const trimmed = value.trim();
    return trimmed.length <= 200 && !/[\x00-\x1f\x7f]/u.test(trimmed) ? trimmed : '';
  }
  return { source: bound(params.source), medium: bound(params.medium), campaign: bound(params.campaign) };
}
