/** Resource IDs are UUIDs; routes must validate incoming strings before using them. */
export type UUID = string;

export const LEAD_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Converted",
  "Lost",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Normalized JSON records: absent optional text is represented by null. */
export interface Campaign {
  id: UUID;
  name: string;
  description: string | null;
}

export interface Lead {
  id: UUID;
  campaignId: UUID;
  name: string;
  email: string;
  source: string;
  notes: string | null;
  status: LeadStatus;
}

export type CampaignInput = Pick<Campaign, "name"> & {
  description?: string | null;
};

export type LeadInput = Pick<Lead, "campaignId" | "name" | "email" | "source" | "status"> & {
  notes?: string | null;
};

/** GET /api/lead-counts data: only combinations with at least one lead are returned. */
export interface LeadCount {
  campaignId: UUID;
  status: LeadStatus;
  count: number;
}

// GET /api/leads data remains Lead[]; query: search, campaignId, status, page (1–10000), pageSize (1–100, default 50).

/** All /api/auth, /api/campaigns, /api/leads and /api/lead-counts responses use this envelope. */
export type ApiSuccess<T> = { data: T };
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
    /** Field names map to one or more human-readable validation messages. */
    fieldErrors?: Record<string, string[]>;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
