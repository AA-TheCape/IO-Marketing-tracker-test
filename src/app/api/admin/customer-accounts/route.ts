import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { readSignInBody } from '@/lib/server/sign-in-body.mjs';
import { accountPage, provisionInput } from '@/lib/server/customer-account-input.mjs';
import { listCustomerAccounts, provisionCustomer } from '@/lib/server/customer-accounts';

export async function GET(request: Request) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const page = accountPage(new URL(request.url).searchParams);
  if (!page) return Response.json({ error: 'Invalid page' }, { status: 400 });
  return Response.json(await listCustomerAccounts(page), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  let input: unknown;
  try { input = await readSignInBody(request); }
  catch { return Response.json({ error: 'Invalid account details' }, { status: 400 }); }
  const data = provisionInput(input);
  if (!data) return Response.json({ error: 'Invalid account details' }, { status: 400 });
  try {
    const account = await provisionCustomer(data.email, data.password);
    return Response.json({ account }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505' &&
        'constraint' in error && error.constraint === 'customer_accounts_email_lower_unique') {
      return Response.json({ error: 'Customer email already exists' }, { status: 409 });
    }
    throw error;
  }
}
