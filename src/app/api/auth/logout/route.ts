import { NextResponse } from "next/server";
import { checkWriteOrigin, clearSessionCookie, readSessionToken, revokeSession, revokeTicketSession, clearTicketCookie } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rejected = checkWriteOrigin(request);
  if (rejected) return rejected;
  // Idempotent logout: revoke the presented session when present, then clear its cookie.
  await revokeSession(readSessionToken(request));
  await revokeTicketSession(request);
  const response = NextResponse.json({ data: { signedOut: true } }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookie(response);
  clearTicketCookie(response);
  return response;
}
