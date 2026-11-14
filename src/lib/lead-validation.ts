import { LEAD_STATUSES, type LeadInput } from "./contracts.ts";
import { isUUID } from "./campaign-validation.ts";

type FieldErrors = Record<string, string[]>;
type Valid<T> = { ok: true; value: T };
type Invalid = { ok: false; fieldErrors: FieldErrors };

const textLength = (text: string) => Array.from(text).length;

// Accommodates 5000 notes code points plus the other maximum-length fields,
// even when every astral character is JSON-escaped as two Unicode surrogates.
export const LEAD_JSON_MAX_BYTES = 96 * 1024;

/** Keep the accepted contact values within the baseline migration's constraints. */
export function validateLead(body: unknown): Valid<LeadInput> | Invalid;
export function validateLead(body: unknown, partial: true): Valid<Partial<LeadInput>> | Invalid;
export function validateLead(body: unknown, partial = false): Valid<Partial<LeadInput>> | Invalid {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, fieldErrors: { body: ["Expected a JSON object"] } };
  }
  const fields = body as Record<string, unknown>;
  const fieldErrors: FieldErrors = {};
  const value: Partial<LeadInput> = {};
  const allowed = ["campaignId", "name", "email", "source", "notes", "status"];
  for (const key of Object.keys(fields)) {
    if (!allowed.includes(key)) fieldErrors[key] = ["Unknown field"];
  }
  if (partial && Object.keys(fields).length === 0) fieldErrors.body = ["At least one field is required"];

  if (!partial || Object.hasOwn(fields, "campaignId")) {
    if (typeof fields.campaignId !== "string" || !isUUID(fields.campaignId)) {
      fieldErrors.campaignId = ["Must be a campaign UUID"];
    } else value.campaignId = fields.campaignId;
  }
  for (const key of ["name", "source"] as const) {
    if (!partial || Object.hasOwn(fields, key)) {
      const raw = fields[key];
      if (typeof raw !== "string" || !raw.trim() || textLength(raw.trim()) > 200) {
        fieldErrors[key] = ["Must be 1 to 200 characters"];
      } else if (raw.includes("\0")) {
        fieldErrors[key] = ["Must not contain NUL"];
      } else value[key] = raw.trim();
    }
  }
  if (!partial || Object.hasOwn(fields, "email")) {
    const raw = fields.email;
    // No silent whitespace normalization of contact details; match the DB email check.
    // (?![\s\S]) is an absolute end anchor: $ also matches before a final newline.
    if (typeof raw !== "string" || textLength(raw) < 3 || textLength(raw) > 320 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+(?![\s\S])/.test(raw)) {
      fieldErrors.email = ["Must be a valid email address of at most 320 characters without whitespace"];
    } else if (raw.includes("\0")) {
      fieldErrors.email = ["Must not contain NUL"];
    } else value.email = raw;
  }
  if (Object.hasOwn(fields, "notes")) {
    if (fields.notes !== null && (typeof fields.notes !== "string" || textLength(fields.notes) > 5000)) {
      fieldErrors.notes = ["Must be text of at most 5000 characters or null"];
    } else if (typeof fields.notes === "string" && fields.notes.includes("\0")) {
      fieldErrors.notes = ["Must not contain NUL"];
    } else value.notes = fields.notes as string | null;
  }
  if (!partial || Object.hasOwn(fields, "status")) {
    if (typeof fields.status !== "string" || !LEAD_STATUSES.some((status) => status === fields.status)) {
      fieldErrors.status = ["Must be New, Contacted, Qualified, Converted, or Lost"];
    } else value.status = fields.status as LeadInput["status"];
  }
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, value };
}

/** Only the lead-to-campaign FK denotes an absent campaign (including deletion races). */
export function isMissingLeadCampaign(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const pgError = error as { code?: unknown; constraint?: unknown };
  return pgError.code === "23503" && pgError.constraint === "leads_campaign_id_fkey";
}

/** Bound both the number of records and the page offset before accessing the database. */
export function leadPage(value: string | null): number | null {
  if (value === null) return 1;
  if (!/^[1-9][0-9]*$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page <= 10000 ? page : null;
}
