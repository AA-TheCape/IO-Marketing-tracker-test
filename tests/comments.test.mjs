import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

async function validationModule() {
  const { outputText } = ts.transpileModule(await source('../src/lib/server/comment-validation.ts'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('comment bodies accept bounded multiline plain text but reject blank, controls and supplied authorship', async () => {
  const { validateCommentBody } = await validationModule();
  assert.equal(validateCommentBody({ body: '  first line\nsecond line  ' }), 'first line\nsecond line');
  assert.equal(validateCommentBody({ body: 'x'.repeat(5000) }), 'x'.repeat(5000));
  for (const value of [{ body: '' }, { body: '  \n  ' }, { body: 'x'.repeat(5001) },
    { body: 'hello\u0000world' }, { body: 'hello\u001bworld' }, { body: 10 },
    { body: 'hello', administrator_id: 'forged' }, { body: 'hello', customer_id: 'forged' },
    { body: 'hello', id: 'forged' }, [], null]) {
    assert.equal(validateCommentBody(value), null);
  }
});

test('GET and POST guard the session, validate IDs, and guard writes with Origin and session author', async () => {
  const route = await source('../src/app/api/tickets/[id]/comments/route.ts');
  assert.match(route, /export async function GET\(/);
  assert.match(route, /export async function POST\(/);
  assert.equal(route.match(/requireAdministrator\(request\)/g)?.length, 2);
  assert.equal(route.match(/requireWriteOrigin\(request\)/g)?.length, 1);
  assert.equal(route.match(/validTicketId\(id\)/g)?.length, 2);
  assert.match(route, /readTicketBody\(request\)/);
  assert.match(route, /validateCommentBody\(input\)/);
  assert.match(route, /createComment\(id, admin\.id, body\)/);
  assert.match(route, /comments === null \? notFound\(\)/);
  assert.match(route, /comment === null \? notFound\(\)/);
  assert.doesNotMatch(route, /export async function (PATCH|PUT|DELETE)\(/);
});

test('history distinguishes empty from deleted tickets and returns author-joined chronological entries', async () => {
  const persistence = await source('../src/lib/server/comments.ts');
  const schema = await source('../migrations/0001_baseline.sql');
  const ticket = await source('../src/lib/server/tickets.ts');
  assert.match(persistence, /FROM tickets t\s+LEFT JOIN ticket_comments c ON c\.ticket_id = t\.id/);
  assert.match(persistence, /LEFT JOIN administrators a ON a\.id = c\.administrator_id/);
  assert.match(persistence, /WHERE t\.id = \$1 AND t\.deleted_at IS NULL/);
  assert.match(persistence, /ORDER BY c\.created_at ASC, c\.id ASC/);
  assert.match(persistence, /if \(result\.rows\.length === 0\) return null/);
  assert.match(persistence, /filter\(\(row\) => row\.comment_id !== null\)/);
  for (const field of ['body', 'administrator_name', 'customer_name', 'created_at']) {
    assert.match(persistence, new RegExp(`${field}: row\\.`));
  }
  assert.match(persistence, /id: row\.comment_id/);
  assert.match(schema, /ticket_id uuid NOT NULL REFERENCES tickets\(id\) ON DELETE RESTRICT/);
  assert.match(schema, /ticket_comments_immutable BEFORE UPDATE OR DELETE/);
  assert.match(ticket, /UPDATE tickets SET deleted_at = now\(\)/);
  assert.doesNotMatch(ticket, /DELETE FROM tickets/i);
});

test('insert binds ticket, author and body and locks active ticket against concurrent deletion', async () => {
  const persistence = await source('../src/lib/server/comments.ts');
  assert.match(persistence, /SELECT id FROM tickets WHERE id = \$1 AND deleted_at IS NULL FOR UPDATE/);
  assert.match(persistence, /if \(ticket\.rowCount === 0\)/);
  assert.match(persistence, /INSERT INTO ticket_comments \(ticket_id, administrator_id, body\)\s+VALUES \(\$1, \$2, \$3\)/);
  assert.match(persistence, /\[ticketId, administratorId, body\]/);
  assert.match(persistence, /JOIN administrators a ON a\.id = c\.administrator_id/);
  assert.match(persistence, /await client\.query\('COMMIT'\)/);
  assert.match(persistence, /client\.release\(\)/);
  assert.doesNotMatch(persistence, /UPDATE ticket_comments|DELETE FROM ticket_comments/);
});
