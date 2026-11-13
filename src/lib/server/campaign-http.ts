import "server-only";

import { NextResponse } from "next/server";
import type { ApiError, ApiErrorCode } from "../contracts";
import type { CampaignFields } from "../campaign-validation";

export function campaignError(code: ApiErrorCode, message: string, status: number, fieldErrors?: CampaignFields) {
  return NextResponse.json<ApiError>({ error: { code, message, ...(fieldErrors && { fieldErrors }) } },
    { status, headers: { "Cache-Control": "no-store" } });
}

export function campaignSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Bound the actual streamed bytes rather than trusting Content-Length. */
export async function campaignBody(request: Request, maxBytes = 8192): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse<ApiError> }> {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type") ?? "")) {
    return { ok: false, response: campaignError("VALIDATION_ERROR", "JSON request required", 400) };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, response: campaignError("VALIDATION_ERROR", "JSON body required", 400) };
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { ok: false, response: campaignError("VALIDATION_ERROR", "JSON body too large", 400) };
      }
      chunks.push(value);
    }
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown };
  } catch {
    return { ok: false, response: campaignError("VALIDATION_ERROR", "Invalid JSON body", 400) };
  }
}
