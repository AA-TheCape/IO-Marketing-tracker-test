import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { readSignInBody } from '@/lib/server/sign-in-body.mjs';
import { accountId, rotationInput } from '@/lib/server/customer-account-input.mjs';
import { rotateCustomerCredential } from '@/lib/server/customer-accounts';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const { id } = await params;
  if (!accountId(id)) return Response.json({ error: 'Customer not found' }, { status: 404 });
  let input: unknown;
  try { input = await readSignInBody(request); }
  catch { return Response.json({ error: 'Invalid credential' }, { status: 400 }); }
  const data = rotationInput(input);
  if (!data) return Response.json({ error: 'Invalid credential' }, { status: 400 });
  if (!await rotateCustomerCredential(id, data.password)) {
    return Response.json({ error: 'Customer not found' }, { status: 404 });
  }
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
