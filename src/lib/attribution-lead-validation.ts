// Shared matching policy: webhook order email must use this same normalization.
export const ATTRIBUTION_LEAD_MAX_BYTES = 8192;

export type AttributionLeadInput = Readonly<{
  email: string;
  source: string;
  medium: string;
  campaign: string;
}>;

type Validation = { ok: true; value: AttributionLeadInput } | { ok: false };

export function normalizeAttributionEmail(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 320) return null;
  const email = value.trim().toLowerCase();
  // Require a dot in the domain, forbid whitespace and controls (including NUL).
  // Check again after case folding, which can expand some Unicode characters.
  if (email.length < 3 || email.length > 320 ||
      !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(email)) return null;
  return email;
}

function dimension(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 &&
    !/[\x00-\x1f\x7f]/u.test(trimmed) ? trimmed : null;
}

export function validateAttributionLead(value: unknown): Validation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false };
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).length !== 4 ||
      !['email', 'source', 'medium', 'campaign'].every(key => Object.hasOwn(fields, key))) return { ok: false };
  const email = normalizeAttributionEmail(fields.email);
  const source = dimension(fields.source);
  const medium = dimension(fields.medium);
  const campaign = dimension(fields.campaign);
  if (email === null || source === null || medium === null || campaign === null) return { ok: false };
  return { ok: true, value: { email, source, medium, campaign } };
}
