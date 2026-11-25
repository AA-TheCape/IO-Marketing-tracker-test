import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('explicit administrator-only linking and unlinking validate IDs and active ticket/account atomically', async () => {
  const route = await source('../src/app/api/tickets/[id]/customer/route.ts');
  const domain = await source('../src/lib/server/tickets.ts');
  const accounts = await source('../src/lib/server/customer-account-input.mjs');
  assert.match(route, /export async function PUT/);
  assert.match(route, /requireAdministrator\(request\)/);
  assert.match(route, /if \(admin instanceof Response\) return admin/);
  assert.match(route, /requireWriteOrigin\(request\)/);
  assert.match(route, /validTicketId\(id\)/);
  assert.match(route, /Object\.keys\(body\)\.length !== 1/);
  assert.match(route, /accountId\(customerId\)/);
  assert.match(route, /customerId !== null/);
  assert.match(route, /linkTicketCustomer\(id, customerId\)/);
  assert.match(route, /ticketResponse\(\{ error: 'Active ticket or customer account not found' \}, 404\)/);
  assert.match(accounts, /export function accountId/);
  assert.match(domain, /UPDATE tickets SET customer_id = \$2, updated_at = now\(\)/);
  assert.match(domain, /tickets\.id = \$1 AND tickets\.deleted_at IS NULL/);
  assert.match(domain, /\$2::uuid IS NULL OR EXISTS \(SELECT 1 FROM customer_accounts WHERE id = \$2::uuid\)/);
  assert.match(domain, /\[id, customerId\]/);
  assert.doesNotMatch(domain.slice(domain.indexOf('export async function linkTicketCustomer'), domain.indexOf('export async function deleteTicket')), /customer_email/);
});

test('contact email is not ownership; ordinary edits and deletion remain admin-only and customer routes cannot mutate links', async () => {
  const ticketRoute = await source('../src/app/api/tickets/[id]/route.ts');
  const collection = await source('../src/app/api/tickets/route.ts');
  const validation = await source('../src/lib/server/ticket-validation.ts');
  const customerRoute = await source('../src/app/api/customer/tickets/[id]/route.ts');
  const customerCollection = await source('../src/app/api/customer/tickets/route.ts');
  const detail = await source('../src/app/tickets/ticket-detail.tsx');
  const control = await source('../src/app/tickets/ticket-customer-link.tsx');
  for (const route of [ticketRoute, collection]) assert.match(route, /requireAdministrator\(request\)/);
  assert.match(ticketRoute, /export async function PATCH/);
  assert.match(ticketRoute, /export async function DELETE/);
  assert.match(validation, /keys\.some\(\(key\) => !fields\.includes/);
  assert.doesNotMatch(validation.match(/const fields = .*;/)?.[0] ?? '', /customer_id/);
  assert.doesNotMatch(customerRoute, /export async function (PUT|PATCH|DELETE)/);
  assert.doesNotMatch(customerCollection, /export async function (PUT|PATCH|DELETE)/);
  assert.match(detail, /<TicketForm/);
  assert.match(detail, /<TicketComments/);
  assert.match(detail, /<TicketCustomerLink/);
  assert.match(detail, /Delete ticket/);
  assert.match(control, /\/api\/admin\/customer-accounts\?page=/);
  assert.match(control, /JSON\.stringify\(\{ customer_id: selected \}\)/);
  assert.match(control, /JSON\.stringify\(\{ customer_id: null \}\)/);
  assert.doesNotMatch(control, /ticket\.customer_email.*selected/);
});
