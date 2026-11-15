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

test('ticket payloads validate required fields, patch semantics, enumerations and identifiers', async () => {
  const { validateTicketBody, validTicketId } = await validationModule();
  const input = { customer_name: '  Ada  ', customer_email: 'ada@example.org', subject: 'Issue', description: 'Something broke' };
  assert.deepEqual(validateTicketBody(input, 'create'), { ...input, customer_name: 'Ada', customer_phone: null, status: 'open', priority: 'normal' });
  assert.equal(validateTicketBody({ ...input, customer_email: 'invalid' }, 'create'), null);
  assert.equal(validateTicketBody({ ...input, status: 'arbitrary' }, 'create'), null);
  assert.equal(validateTicketBody({ ...input, customer_phone: 'x'.repeat(51) }, 'create'), null);
  assert.equal(validateTicketBody({ ...input, description: 'x'.repeat(10001) }, 'create'), null);
  assert.equal(validateTicketBody({ ...input, description: 'first line\u0000second line' }, 'create'), null);
  assert.deepEqual(validateTicketBody({ ...input, description: 'first line\nsecond line' }, 'create'),
    { ...input, customer_name: 'Ada', description: 'first line\nsecond line', customer_phone: null, status: 'open', priority: 'normal' });
  assert.equal(validateTicketBody({ ...input, customer_id: 'foreign' }, 'create'), null);
  assert.equal(validateTicketBody({}, 'patch'), null);
  assert.deepEqual(validateTicketBody({ status: 'resolved', priority: 'urgent' }, 'patch'), { status: 'resolved', priority: 'urgent' });
  assert.equal(validateTicketBody({ description: 'first line\u0000second line' }, 'patch'), null);
  assert.deepEqual(validateTicketBody({ description: 'first line\nsecond line' }, 'patch'), { description: 'first line\nsecond line' });
  assert.equal(validateTicketBody({ subject: '' }, 'patch'), null);
  assert.equal(validTicketId('bad-id'), false);
  assert.equal(validTicketId('6df6dc22-c364-4d20-a471-c291e113efb6'), true);
});

test('listing rejects wildcard-sized search, duplicate filters and excessive offsets; escapes LIKE patterns', async () => {
  const { validateTicketList, searchPattern } = await validationModule();
  assert.deepEqual(validateTicketList(new URLSearchParams()), { search: null, status: null, priority: null, page: 1, pageSize: 20 });
  assert.equal(validateTicketList(new URLSearchParams('status=unknown')), null);
  assert.equal(validateTicketList(new URLSearchParams('priority=high&priority=low')), null);
  assert.equal(validateTicketList(new URLSearchParams('page=10001')), null);
  assert.equal(validateTicketList(new URLSearchParams('pageSize=101')), null);
  assert.equal(validateTicketList(new URLSearchParams({ search: 'x'.repeat(101) })), null);
  assert.equal(searchPattern('a%_\\b'), '%a\\%\\_\\\\b%');
  assert.deepEqual(validateTicketList(new URLSearchParams('status=open&priority=low&page=3&pageSize=10&search=abc')),
    { search: 'abc', status: 'open', priority: 'low', page: 3, pageSize: 10 });
});

test('ticket routes enforce administrator sessions and write Origins on every operation', async () => {
  const collection = await source('../src/app/api/tickets/route.ts');
  const item = await source('../src/app/api/tickets/[id]/route.ts');
  for (const [route, methods, writes] of [[collection, ['GET', 'POST'], 1], [item, ['GET', 'PATCH', 'DELETE'], 2]]) {
    for (const method of methods) assert.match(route, new RegExp(`export async function ${method}\\(`));
    assert.equal(route.match(/requireAdministrator\(request\)/g)?.length, methods.length);
    assert.equal(route.match(/requireWriteOrigin\(request\)/g)?.length, writes);
  }
  assert.match(item, /validTicketId\(id\)/);
  assert.match(collection, /validateTicketBody\(body, 'create'\)/);
  assert.match(item, /validateTicketBody\(body, 'patch'\)/);
});

test('create and update have field allowlists and bounded values; list rejects malformed filters and pagination', async () => {
  const validation = await source('../src/lib/server/ticket-validation.ts');
  const body = await source('../src/lib/server/ticket-request.ts');
  for (const name of ['customer_name', 'customer_email', 'customer_phone', 'subject', 'description', 'status', 'priority']) {
    assert.ok(validation.includes(name));
  }
  assert.match(validation, /keys\.some\(\(key\) => !fields\.includes/);
  assert.match(validation, /mode === 'patch' && keys\.length === 0/);
  assert.match(validation, /customer_name: \[1, 200\]/);
  assert.match(validation, /description: \[1, 10000\]/);
  assert.match(validation, /search\.length > 100/);
  assert.match(validation, /sizeNumber > 100/);
  assert.match(validation, /pageNumber > 10000/);
  assert.match(validation, /params\.getAll\(key\)\.length !== 1/);
  assert.match(validation, /search\.replace\(/);
  assert.match(body, /size > 16_384/);
});

test('queries bind all values, use deterministic paging, never expose deleted rows and delete via UPDATE', async () => {
  const sql = await source('../src/lib/server/tickets.ts');
  assert.match(sql, /predicates = \['deleted_at IS NULL'\]/);
  assert.match(sql, /ORDER BY created_at DESC, id DESC LIMIT \$\$\{pageValues\.length - 1\} OFFSET \$\$\{pageValues\.length\}/);
  assert.match(sql, /count\(\*\)::text AS total/);
  assert.match(sql, /pageValues,\s*\);/);
  assert.match(sql, /searchPattern\(input\.search\)/);
  assert.match(sql, /ILIKE \$\$\{values\.length\} ESCAPE/);
  assert.match(sql, /INSERT INTO tickets/);
  assert.match(sql, /WHERE id = \$1 AND deleted_at IS NULL/g);
  assert.equal(sql.match(/WHERE id = \$1 AND deleted_at IS NULL/g)?.length, 3);
  assert.match(sql, /UPDATE tickets SET deleted_at = now\(\), updated_at = now\(\)/);
  assert.doesNotMatch(sql, /DELETE FROM tickets/i);
});
