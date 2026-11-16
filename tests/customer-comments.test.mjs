import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('customer comment API checks the customer session for both reads and writes, with bounded input and Origin protection', async () => {
  const route = await source('../src/app/api/customer/tickets/[id]/comments/route.ts');
  assert.deepEqual([...route.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]), ['GET', 'POST']);
  assert.equal((route.match(/requireCustomer\(request\)/g) ?? []).length, 2);
  assert.equal((route.match(/validTicketId\(id\)/g) ?? []).length, 2);
  assert.match(route, /listCustomerComments\(id, customer\.id\)/);
  assert.match(route, /requireWriteOrigin\(request\)/);
  assert.match(route, /readTicketBody\(request\)/);
  assert.match(route, /validateCommentBody\(input\)/);
  assert.match(route, /createCustomerComment\(id, customer\.id, body\)/);
  assert.match(route, /comments === null \? notFound\(\)/);
  assert.match(route, /comment === null \? notFound\(\)/);
  assert.doesNotMatch(route, /requireAdministrator|export async function (PUT|PATCH|DELETE)\(/);
  const validation = await source('../src/lib/server/comment-validation.ts');
  assert.match(validation, /Object\.keys\(data\)\.length !== 1/);
  assert.match(validation, /body\.length > 5000/);
});

test('both projections include administrator and customer authors, oldest first; ownership and deletion are checked in the read query', async () => {
  const domain = await source('../src/lib/server/comments.ts');
  const admin = await source('../src/app/api/tickets/[id]/comments/route.ts');
  assert.match(domain, /export async function listCustomerComments\(ticketId: string, customerId: string\)/);
  const customerRead = domain.slice(domain.indexOf('export async function listCustomerComments'), domain.indexOf('export async function createComment'));
  assert.match(customerRead, /FROM tickets t\s+LEFT JOIN ticket_comments c ON c\.ticket_id = t\.id/);
  assert.match(customerRead, /LEFT JOIN administrators a ON a\.id = c\.administrator_id/);
  assert.match(customerRead, /LEFT JOIN customer_accounts ca ON ca\.id = c\.customer_author_id/);
  assert.match(customerRead, /WHERE t\.id = \$1 AND t\.customer_id = \$2 AND t\.deleted_at IS NULL/);
  assert.match(customerRead, /ORDER BY c\.created_at ASC, c\.id ASC/);
  assert.match(customerRead, /\[ticketId, customerId\]/);
  assert.match(customerRead, /if \(result\.rows\.length === 0\) return null/);
  assert.match(customerRead, /return projectComments\(result\.rows\)/);
  const adminRead = domain.slice(domain.indexOf('export async function listComments'), domain.indexOf('export async function listCustomerComments'));
  assert.match(adminRead, /WHERE t\.id = \$1 AND t\.deleted_at IS NULL/);
  assert.match(adminRead, /ORDER BY c\.created_at ASC, c\.id ASC/);
  assert.match(adminRead, /AS administrator_name, ca\.email AS customer_name/);
  assert.match(adminRead, /return projectComments\(result\.rows\)/);
  assert.match(domain, /filter\(\(row\) => row\.comment_id !== null\)/);
  assert.match(admin, /listComments\(id\)/);
  assert.doesNotMatch(customerRead, /customer_email\s*=|UPDATE ticket_comments|DELETE FROM ticket_comments/);
});

test('customer append locks current ownership and active status before insertion, preserving immutable earlier comments', async () => {
  const domain = await source('../src/lib/server/comments.ts');
  const schema = await source('../migrations/0002_customer_identity.sql');
  const baseline = await source('../migrations/0001_baseline.sql');
  const linking = await source('../src/app/api/tickets/[id]/customer/route.ts');
  const tickets = await source('../src/lib/server/tickets.ts');
  const append = domain.slice(domain.indexOf('export async function createCustomerComment'));
  assert.match(append, /await client\.query\('BEGIN'\)/);
  assert.match(append, /SELECT id FROM tickets WHERE id = \$1 AND customer_id = \$2 AND deleted_at IS NULL FOR UPDATE/);
  assert.match(append, /\[ticketId, customerId\]/);
  assert.ok(append.indexOf('FOR UPDATE') < append.indexOf('INSERT INTO ticket_comments'));
  assert.match(append, /if \(ticket\.rowCount === 0\) \{\s+await client\.query\('ROLLBACK'\);\s+return null/);
  assert.match(append, /INSERT INTO ticket_comments \(ticket_id, customer_author_id, body\)\s+VALUES \(\$1, \$2, \$3\)/);
  assert.match(append, /\[ticketId, customerId, body\]/);
  assert.match(append, /NULL::text AS administrator_name/);
  assert.match(append, /JOIN customer_accounts ca ON ca\.id = c\.customer_author_id/);
  assert.match(append, /await client\.query\('COMMIT'\)/);
  assert.match(append, /catch \(error\) \{\s+try \{ await client\.query\('ROLLBACK'\)/);
  assert.match(append, /finally \{\s+client\.release\(\)/);
  assert.doesNotMatch(append, /UPDATE ticket_comments|DELETE FROM ticket_comments/);
  // Reassignment/unlinking and soft deletion update the same ticket row that the
  // append locks; once either change commits the old customer's predicate fails.
  assert.match(linking, /customer_id/);
  assert.match(tickets, /UPDATE tickets SET deleted_at = now\(\)/);
  assert.match(schema, /CHECK \(\(administrator_id IS NULL\) <> \(customer_author_id IS NULL\)\)/);
  assert.match(baseline, /ticket_comments_immutable BEFORE UPDATE OR DELETE/);
});
