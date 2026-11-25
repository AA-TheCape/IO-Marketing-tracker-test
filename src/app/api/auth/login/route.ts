import { NextResponse } from "next/server";
import { checkWriteOrigin, createSession, setSessionCookie, authError } from "@/lib/server/auth";
import { verifyPassword } from "@/lib/server/auth-crypto";
import { query } from "@/lib/server/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rejected = checkWriteOrigin(request);
  if (rejected) return rejected;
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return authError("VALIDATION_ERROR", "JSON request required", 400);
  }
  // Bound credential bodies regardless of a client-supplied Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return authError("VALIDATION_ERROR", "Credentials required", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return authError("VALIDATION_ERROR", "Credentials too large", 400);
      }
      chunks.push(value);
    }
  } catch {
    return authError("VALIDATION_ERROR", "Invalid request body", 400);
  }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { return authError("VALIDATION_ERROR", "Invalid JSON", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return authError("VALIDATION_ERROR", "Credentials required", 400);
  }
  const { password } = body as Record<string, unknown>;
  if (typeof password !== "string" || password.length === 0 || Buffer.byteLength(password) > 1024) {
    return authError("VALIDATION_ERROR", "Invalid credentials", 400);
  }
  const { rows } = await query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM administrators WHERE singleton = true LIMIT 1");
  const administrator = rows[0];
  if (!await verifyPassword(password, administrator?.password_hash ?? null)) {
    return authError("UNAUTHENTICATED", "Invalid credentials", 401);
  }
  const session = await createSession(administrator.id);
  const response = NextResponse.json({ data: { administratorId: administrator.id, expiresAt: session.expiresAt } },
    { headers: { "Cache-Control": "no-store" } });
  setSessionCookie(response, session.token);
  return response;
}
