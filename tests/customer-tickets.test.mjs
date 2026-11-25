import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');
async function validationModule() {
  const { outputText } = ts.transpileModule(await source('../src/lib/server/ticket-validation.ts'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const issue = { customer_name: 'Ada', customer_email: 'contact@example.org',
  subject: 'Help', description: 'Something broke' };

test('customer submission validates bounded contact and issue fields, not identity or administrative fields', async () => {
  const { validateCustomerTicketBody } = await validationModule();
  assert.deepEqual(validateCustomerTicketBody(issue), { ...issue, customer_phone: null, status: 'open', priority: 'normal' });
  for (const field of ['customer_id', 'status', 'priority', 'deleted_at', 'id']) {
    assert.equal(validateCustomerTicketBody({ ...issue, [field]: field === 'status' ? 'open' : 'normal' }), null);
  }
  assert.equal(validateCustomerTicketBody({ ...issue, customer_email: 'invalid' }), null);
  assert.equal(validateCustomerTicketBody({ ...issue, subject: 'x'.repeat(201) }), null);
  assert.equal(validateCustomerTicketBody({ ...issue, description: 'x'.repeat(10001) }), null);
  assert.equal(validateCustomerTicketBody({ ...issue, customer_name: '' }), null);
  assert.equal(validateCustomerTicketBody({ ...issue, customer_phone: 'x'.repeat(51) }), null);
  assert.equal(validateCustomerTicketBody({ ...issue, description: 'a\u0000b' }), null);
  assert.deepEqual(validateCustomerTicketBody({ ...issue, description: 'line one\nline two' }),
    { ...issue, description: 'line one\nline two', customer_phone: null, status: 'open', priority: 'normal' });
});

test('customer pagination rejects extra filters, duplicates, invalid numbers and excessive offsets', async () => {
  const { validateCustomerTicketList } = await validationModule();
  assert.deepEqual(validateCustomerTicketList(new URLSearchParams()), { page: 1, pageSize: 20 });
  assert.deepEqual(validateCustomerTicketList(new URLSearchParams('page=2&pageSize=50')), { page: 2, pageSize: 50 });
  for (const query of ['status=open', 'customer_id=other', 'search=abc', 'page=2&page=3',
    'page=0', 'page=10001', 'pageSize=101', 'pageSize=-1', 'page=99999999999999999999']) {
    assert.equal(validateCustomerTicketList(new URLSearchParams(query)), null, query);
  }
});

test('customer routes require validated customer sessions; only create accepts writes with Origin protection', async () => {
  const collection = await source('../src/app/api/customer/tickets/route.ts');
  const detail = await source('../src/app/api/customer/tickets/[id]/route.ts');
  assert.deepEqual([...collection.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]), ['GET', 'POST']);
  assert.deepEqual([...detail.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]), ['GET']);
  assert.equal((collection.match(/requireCustomer\(request\)/g) ?? []).length, 2);
  assert.equal((detail.match(/requireCustomer\(request\)/g) ?? []).length, 1);
  assert.match(collection, /requireWriteOrigin\(request\)/);
  assert.match(collection, /readTicketBody\(request\)/);
  assert.match(collection, /validateCustomerTicketBody\(body\)/);
  assert.match(collection, /createCustomerTicket\(customer\.id, input\)/);
  assert.match(collection, /listCustomerTickets\(customer\.id, query\)/);
  assert.match(detail, /validTicketId\(id\)/);
  assert.match(detail, /getCustomerTicket\(customer\.id, id\)/);
  assert.match(detail, /'Ticket not found'.*404/);
  assert.doesNotMatch(collection + detail, /requireAdministrator|export async function (PATCH|PUT|DELETE)\(/);
});

test('parameterized customer queries bind ownership at each database operation, excluding unlinked and soft-deleted tickets', async () => {
  const domain = await source('../src/lib/server/customer-tickets.ts');
  assert.match(domain, /INSERT INTO tickets \(customer_id, customer_name, customer_email, customer_phone, subject, description, status, priority\)/);
  assert.match(domain, /VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, 'open', 'normal'\)/);
  assert.match(domain, /\[customerId, input\.customer_name/);
  assert.match(domain, /SELECT count\(\*\)::text AS total FROM tickets WHERE customer_id = \$1 AND deleted_at IS NULL', \[customerId\]/);
  assert.match(domain, /SELECT \$\{columns\} FROM tickets WHERE customer_id = \$1 AND deleted_at IS NULL\s+ORDER BY created_at DESC, id DESC LIMIT \$2 OFFSET \$3/);
  assert.match(domain, /\[customerId, input\.pageSize, \(input\.page - 1\) \* input\.pageSize\]/);
  assert.match(domain, /WHERE id = \$1 AND customer_id = \$2 AND deleted_at IS NULL/);
  assert.match(domain, /\[id, customerId\]/);
  assert.match(domain, /return result\.rows\[0\] \?\? null/);
  assert.doesNotMatch(domain, /customer_email\s*=\s*\$\d+.*AND deleted_at|UPDATE tickets|DELETE FROM tickets/);
  assert.doesNotMatch(domain, /const columns = '[^']*customer_id|const columns = '[^']*deleted_at/);
});
