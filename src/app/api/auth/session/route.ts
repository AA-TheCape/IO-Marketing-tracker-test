import { NextResponse } from "next/server";
import { guardRead } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;
  return NextResponse.json({ data: { administratorId: guard.administratorId } },
    { headers: { "Cache-Control": "no-store" } });
}
