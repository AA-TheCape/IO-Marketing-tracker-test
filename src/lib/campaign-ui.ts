import type { ApiError } from "./contracts";

/** Turn the API error envelope into actionable, non-destructive browser feedback. */
export function campaignFailure(status: number, body: ApiError | null): { message: string; fieldErrors: Record<string, string[]> } {
  if (status === 401 || body?.error.code === "UNAUTHENTICATED") {
    return { message: "Your session has expired. Sign in again to manage campaigns.", fieldErrors: {} };
  }
  if (status === 403 || body?.error.code === "FORBIDDEN") {
    return { message: "You are not authorized to perform this action. Check your access and try again.", fieldErrors: {} };
  }
  if (status === 409 && body?.error.code === "CONFLICT") {
    return { message: "This campaign still has associated leads. Remove or reassign those leads before deleting the campaign. No leads were removed.", fieldErrors: {} };
  }
  if (status === 400 && body?.error.code === "VALIDATION_ERROR") {
    return { message: body.error.message || "Check the campaign fields and try again.", fieldErrors: body.error.fieldErrors ?? {} };
  }
  if (status === 404) return { message: "Campaign not found. Refresh the list and try again.", fieldErrors: {} };
  return { message: "Could not complete the campaign request. Please try again.", fieldErrors: {} };
}
