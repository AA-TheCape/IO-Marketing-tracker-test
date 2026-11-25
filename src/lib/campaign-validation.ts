import type { CampaignInput, UUID } from "./contracts";

export type CampaignFields = Record<string, string[]>;
// The raw name and description are bounded to 200 and 5000 UTF-16 units.
// Each unit can take 6 bytes as a JSON escape; allow field names and punctuation
// while retaining a finite streaming cap.
export const CAMPAIGN_JSON_MAX_BYTES = 64 * 1024;
type Valid<T> = { ok: true; value: T };
type Invalid = { ok: false; fieldErrors: CampaignFields };

/** Reject malformed identifiers before passing them to PostgreSQL's uuid parser. */
export function isUUID(value: string): value is UUID {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function validateCampaign(body: unknown): Valid<CampaignInput> | Invalid;
export function validateCampaign(body: unknown, partial: true): Valid<Partial<CampaignInput>> | Invalid;
export function validateCampaign(body: unknown, partial = false): Valid<Partial<CampaignInput>> | Invalid {
  const fieldErrors: CampaignFields = {};
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, fieldErrors: { body: ["Expected a JSON object"] } };
  }
  const fields = body as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (key !== "name" && key !== "description") fieldErrors[key] = ["Unknown field"];
  }
  if (partial && Object.keys(fields).length === 0) fieldErrors.body = ["At least one field is required"];
  const value: Partial<CampaignInput> = {};
  if (!partial || Object.hasOwn(fields, "name")) {
    if (typeof fields.name !== "string" || fields.name.length > 200 || fields.name.trim().length === 0) {
      fieldErrors.name = ["Name must be 1 to 200 characters"];
    } else if (fields.name.includes("\0")) {
      fieldErrors.name = ["Name must not contain NUL"];
    } else {
      value.name = fields.name.trim();
    }
  }
  if (Object.hasOwn(fields, "description")) {
    if (fields.description !== null && typeof fields.description !== "string") {
      fieldErrors.description = ["Description must be text or null"];
    } else if (typeof fields.description === "string" && fields.description.length > 5000) {
      fieldErrors.description = ["Description must be at most 5000 characters"];
    } else if (typeof fields.description === "string" && fields.description.includes("\0")) {
      fieldErrors.description = ["Description must not contain NUL"];
    } else {
      value.description = fields.description as string | null;
    }
  }
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, value };
}

/** The baseline FK is restrictive; recognize only this constraint, not unrelated DB failures. */
export function isCampaignLeadsConflict(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const pgError = error as { code?: unknown; constraint?: unknown };
  return pgError.code === "23503" && pgError.constraint === "leads_campaign_id_fkey";
}
