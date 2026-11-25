import React from 'react';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test/tickets' });
Object.assign(globalThis, { window: dom.window, self: dom.window, document: dom.window.document, FormData: dom.window.FormData, HTMLElement: dom.window.HTMLElement, MutationObserver: dom.window.MutationObserver });
const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react');
const { default: TicketListView } = await import('../src/app/tickets/ticket-list');
const { default: TicketForm } = await import('../src/app/tickets/ticket-form');
const { default: TicketDetail } = await import('../src/app/tickets/ticket-detail');
const { default: TicketComments } = await import('../src/app/tickets/ticket-comments');
const { ticketQuery } = await import('../src/app/tickets/ticket-ui');
const { default: CustomerAccounts } = await import('../src/app/tickets/customers/customer-accounts');
const { default: TicketCustomerLink } = await import('../src/app/tickets/ticket-customer-link');
const { default: CustomerSignInForm } = await import('../src/app/customer/sign-in/sign-in-form');
const { default: CustomerTicketForm } = await import('../src/app/customer/tickets/new/customer-ticket-form');
const { default: CustomerTicketListView } = await import('../src/app/customer/tickets/customer-ticket-list');
const { default: CustomerTicketDetail } = await import('../src/app/customer/tickets/customer-ticket-detail');
const { default: CustomerSignOutButton } = await import('../src/app/customer/tickets/sign-out-button');

const ticket = { id: '80c05fa2-65c7-4f42-bffd-f791355b23c2', customer_name: 'Ada', customer_email: 'ada@example.test', customer_phone: null, subject: 'Campaign issue', description: 'Needs help', status: 'open', priority: 'normal', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
const requests: { url: string; init?: RequestInit }[] = [];
let reply: (url: string, init?: RequestInit) => unknown;
beforeEach(() => {
  requests.length = 0;
  reply = () => ok({ tickets: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  globalThis.fetch = (async (url: string, init?: RequestInit) => { requests.push({ url, init }); return reply(url, init); }) as typeof fetch;
});
afterEach(cleanup);

test('customer sign-in submits only credentials to the customer session API and navigates to protected tickets', async () => {
  reply = () => ok({ ok: true });
  const view = render(<CustomerSignInForm />);
  assert.equal(view.container.querySelectorAll('form').length, 1);
  assert.equal(view.container.querySelectorAll('input').length, 2);
  assert.equal(view.container.querySelector('a[href*="register"]'), null);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'customer@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'private password' } });
  const originalWindow = globalThis.window;
  const destinations: string[] = [];
  // jsdom does not implement navigation; replace only the global used by the form.
  Object.assign(globalThis, { window: { location: { assign: (path: string) => destinations.push(path) } } });
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => assert.deepEqual(destinations, ['/customer/tickets']), { container: dom.window.document });
  } finally {
    Object.assign(globalThis, { window: originalWindow });
  }
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/customer/sign-in');
  assert.equal(requests[0].init?.method, 'POST');
  assert.equal(requests[0].init?.credentials, 'same-origin');
  assert.equal((requests[0].init?.headers as Record<string, string>)['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(requests[0].init?.body as string), { email: 'customer@example.test', password: 'private password' });
});

test('customer sign-in uses the same generic error for unknown accounts and wrong credentials, with no registration', async () => {
  reply = () => ({ ok: false, status: 401, json: async () => ({ error: 'Account does not exist' }) });
  const view = render(<CustomerSignInForm />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'unknown@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  const generic = 'Unable to sign in. Check your credentials and try again.';
  assert.equal((await screen.findByRole('alert')).textContent, generic);
  assert.doesNotMatch(view.container.textContent!, /Account does not exist|register|sign up|create account/i);
  reply = () => ({ ok: false, status: 400, json: async () => ({ error: 'Invalid credentials' }) });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => assert.equal(screen.getByRole('alert').textContent, generic));
  assert.equal(requests.length, 2);
});

test('customer issue form submits only bounded contact and issue fields and navigates to the created ticket', async () => {
  reply = () => ({ ok: true, status: 201, json: async () => ({ ticket }) });
  const view = render(<CustomerTicketForm />);
  const inputs = Array.from(view.container.querySelectorAll('input, textarea'));
  assert.deepEqual(inputs.map((input) => input.getAttribute('name')),
    ['customer_name', 'customer_email', 'customer_phone', 'subject', 'description']);
  assert.deepEqual(inputs.map((input) => input.getAttribute('maxlength')), ['200', '320', '50', '200', '10000']);
  assert.equal(view.container.querySelector('select'), null);
  assert.equal(view.container.querySelector('[name="customer_id"], [name="status"], [name="priority"]'), null);
  assert.equal(view.container.querySelectorAll('button').length, 1);
  assert.doesNotMatch(view.container.textContent!, /save changes|delete ticket|link customer account/i);
  fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: ' Ada ' } });
  fireEvent.change(screen.getByLabelText('Contact email'), { target: { value: 'ada@example.test' } });
  fireEvent.change(screen.getByLabelText('Contact phone (optional)'), { target: { value: ' 123 ' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: ' Campaign issue ' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: ' Needs help ' } });
  const originalWindow = globalThis.window;
  const destinations: string[] = [];
  Object.assign(globalThis, { window: { location: { assign: (path: string) => destinations.push(path) } } });
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Submit issue' }));
    await waitFor(() => assert.deepEqual(destinations, [`/customer/tickets/${ticket.id}`]), { container: dom.window.document });
  } finally {
    Object.assign(globalThis, { window: originalWindow });
  }
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/customer/tickets');
  assert.equal(requests[0].init?.method, 'POST');
  assert.equal(requests[0].init?.credentials, 'same-origin');
  assert.equal((requests[0].init?.headers as Record<string, string>)['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(requests[0].init?.body as string), {
    customer_name: 'Ada', customer_email: 'ada@example.test', customer_phone: '123',
    subject: 'Campaign issue', description: 'Needs help',
  });
});

test('customer submission keeps the draft and reports validation and request failures', async () => {
  const view = render(<CustomerTicketForm />);
  fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: '   ' } });
  fireEvent.change(screen.getByLabelText('Contact email'), { target: { value: 'ada@example.test' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Campaign issue' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Needs help' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit issue' }));
  assert.match((await screen.findByRole('alert')).textContent!, /Complete the required fields/);
  assert.equal(requests.length, 0);
  fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: 'Ada' } });
  reply = () => ({ ok: false, status: 400 });
  fireEvent.click(screen.getByRole('button', { name: 'Submit issue' }));
  await waitFor(() => assert.match(screen.getByRole('alert').textContent!, /Check the ticket information/));
  assert.equal(JSON.parse(requests[0].init?.body as string).customer_phone, null);
  reply = () => { throw new Error('offline'); };
  fireEvent.click(screen.getByRole('button', { name: 'Submit issue' }));
  await waitFor(() => assert.match(screen.getByRole('alert').textContent!, /Unable to submit your issue/));
  assert.equal((screen.getByLabelText('Description') as HTMLTextAreaElement).value, 'Needs help');
  assert.equal(view.container.querySelectorAll('button').length, 1);
});

test('expired customer submission redirects to customer sign-in, not administrator sign-in', async () => {
  reply = () => ({ ok: false, status: 401 });
  render(<CustomerTicketForm />);
  fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Contact email'), { target: { value: 'ada@example.test' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Issue' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Details' } });
  const originalWindow = globalThis.window;
  const destinations: string[] = [];
  Object.assign(globalThis, { window: { location: { assign: (path: string) => destinations.push(path) } } });
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Submit issue' }));
    await waitFor(() => assert.deepEqual(destinations, ['/customer/sign-in']), { container: dom.window.document });
  } finally {
    Object.assign(globalThis, { window: originalWindow });
  }
});

test('account management provisions and rotates without rendering credential material', async () => {
  const account = { id: 'a9ecf7ca-e0ca-41a3-abd4-2bfb0c854d00', email: 'person@example.test', created_at: '2026-01-01T00:00:00Z' };
  reply = (_url, init) => init?.method === 'POST' ? ok({ account }) : ok({ accounts: [account], page: 1, hasNext: false });
  const view = render(<CustomerAccounts />);
  assert.ok(await screen.findByText('person@example.test'));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'person@example.test' } });
  fireEvent.change(screen.getByLabelText('Initial password'), { target: { value: 'long private password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create customer account' }));
  assert.ok(await screen.findByText(/Account created/));
  assert.equal(requests.find((r) => r.init?.method === 'POST')?.url, '/api/admin/customer-accounts');
  assert.deepEqual(JSON.parse(requests.find((r) => r.init?.method === 'POST')?.init?.body as string),
    { email: account.email, password: 'long private password' });
  assert.equal((screen.getByLabelText('Initial password') as HTMLInputElement).value, '');
  fireEvent.change(screen.getByLabelText('New password for person@example.test'), { target: { value: 'another private password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Rotate credential' }));
  assert.ok(await screen.findByText(/previous customer sessions revoked/));
  assert.equal(requests.at(-1)?.url, `/api/admin/customer-accounts/${account.id}/credential`);
  assert.deepEqual(JSON.parse(requests.at(-1)?.init?.body as string), { password: 'another private password' });
  assert.equal((screen.getByLabelText('New password for person@example.test') as HTMLInputElement).value, '');
  assert.equal(view.container.textContent?.includes('another private password'), false);
});

test('administrator explicitly links a different-email account, unlinks it, and retains edits and deletion', async () => {
  const account = { id: 'a9ecf7ca-e0ca-41a3-abd4-2bfb0c854d00', email: 'different@example.test' };
  let current = { ...ticket, customer_id: null as string | null };
  reply = (url, init) => {
    if (url.includes('/customer') && init?.method === 'PUT') {
      current = { ...current, customer_id: JSON.parse(init.body as string).customer_id };
      return ok({ ticket: current });
    }
    if (url.includes('/customer-accounts')) return ok({ accounts: [account], page: 1, hasNext: false });
    return ok(url.endsWith('/comments') ? { comments: [] } : { ticket: current });
  };
  const view = render(<TicketDetail id={ticket.id} />);
  assert.ok(await screen.findByRole('heading', { name: 'Ticket owner' }));
  assert.ok(await screen.findByRole('option', { name: /different@example.test/ }));
  assert.match(view.container.textContent!, /Linked customer account: None/);
  fireEvent.change(screen.getByLabelText('Customer account (page 1)'), { target: { value: account.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Link customer account' }));
  assert.ok(await screen.findByText('Customer account linked.'));
  assert.deepEqual(JSON.parse(requests.at(-1)!.init?.body as string), { customer_id: account.id });
  assert.match(view.container.textContent!, new RegExp(`Linked customer account: ${account.id}`));
  fireEvent.click(screen.getByRole('button', { name: 'Unlink customer account' }));
  assert.ok(await screen.findByText('Customer account unlinked.'));
  assert.deepEqual(JSON.parse(requests.at(-1)!.init?.body as string), { customer_id: null });
  assert.ok(screen.getByRole('button', { name: 'Save changes' }));
  assert.ok(screen.getByRole('button', { name: 'Delete ticket' }));
});

test('account selection failures do not change ownership', async () => {
  const account = { id: 'a9ecf7ca-e0ca-41a3-abd4-2bfb0c854d00', email: 'elsewhere@example.test' };
  reply = (_url, init) => init?.method === 'PUT' ? { ok: false, status: 404 } : ok({ accounts: [account], hasNext: false });
  const saved: unknown[] = [];
  render(<TicketCustomerLink ticket={{ ...ticket, customer_id: null }} onSaved={(value) => saved.push(value)} />);
  assert.ok(await screen.findByRole('option', { name: /elsewhere@example.test/ }));
  fireEvent.change(screen.getByLabelText('Customer account (page 1)'), { target: { value: account.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Link customer account' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(saved.length, 0);
});

test('list renders empty state, bounded filters and linked results', async () => {
  const view = render(<TicketListView />);
  assert.ok(await screen.findByText('No tickets match these filters.'));
  reply = () => ok({ tickets: [ticket], page: 1, pageSize: 20, total: 1, totalPages: 1 });
  fireEvent.change(screen.getByLabelText('Search tickets'), { target: { value: 'Campaign' } });
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'open' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  assert.equal((await screen.findByRole('link', { name: 'Campaign issue' })).getAttribute('href'), `/tickets/${ticket.id}`);
  assert.match(requests.at(-1)!.url, /search=Campaign&status=open&page=1&pageSize=20/);
  assert.equal(screen.getByText('Ada · Open · Normal') !== null, true);
  view.unmount();
  assert.equal(new URLSearchParams(ticketQuery({ search: 'x'.repeat(150), status: 'invalid', priority: '', page: 20000 })).get('search')?.length, 100);
});

test('list reports failed loads and permits retry', async () => {
  reply = () => ({ ok: false, status: 500 });
  render(<TicketListView />);
  assert.ok(await screen.findByRole('alert'));
  reply = () => ok({ tickets: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  assert.ok(await screen.findByText('No tickets match these filters.'));
});

test('create submits mapped values and reports validation failure', async () => {
  reply = () => ({ ok: false, status: 400 });
  render(<TicketForm />);
  fireEvent.change(screen.getByLabelText('Customer name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Customer email'), { target: { value: 'ada@example.test' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Campaign issue' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Needs help' } });
  fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'urgent' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create ticket' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests[0].url, '/api/tickets');
  assert.equal(requests[0].init?.method, 'POST');
  assert.deepEqual(JSON.parse(requests[0].init?.body as string), { customer_name: 'Ada', customer_email: 'ada@example.test', customer_phone: null, subject: 'Campaign issue', description: 'Needs help', status: 'open', priority: 'urgent' });
});

test('detail edits via PATCH and only deletes after confirmation', async () => {
  reply = (url, init) => ok(url.includes('/customer-accounts') ? { accounts: [], hasNext: false } : url.endsWith('/comments') ? { comments: [] } : { ticket });
  dom.window.confirm = () => false;
  render(<TicketDetail id={ticket.id} />);
  assert.ok(await screen.findByRole('heading', { name: 'Edit ticket' }));
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'resolved' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  assert.ok(await screen.findByText('Ticket saved.'));
  assert.equal(requests.at(-1)?.init?.method, 'PATCH');
  assert.equal(JSON.parse(requests.at(-1)?.init?.body as string).status, 'resolved');
  fireEvent.click(screen.getByRole('button', { name: 'Delete ticket' }));
  assert.equal(requests.some((request) => request.init?.method === 'DELETE'), false);
  dom.window.confirm = () => true;
  reply = (url, init) => init?.method === 'DELETE' ? { ok: false, status: 500 } : ok(url.includes('/customer-accounts') ? { accounts: [], hasNext: false } : url.endsWith('/comments') ? { comments: [] } : { ticket });
  fireEvent.click(screen.getByRole('button', { name: 'Delete ticket' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests.at(-1)?.init?.method, 'DELETE');
});

test('detail loads ticket-scoped immutable comments with author, time and escaped plain text', async () => {
  const older = { id: 'a', body: '<img src=x onerror=alert(1)>\nSecond line', administrator_name: 'admin@example.test', created_at: '2026-01-01T00:00:00Z' };
  const newer = { id: 'b', body: 'Follow-up', administrator_name: 'another@example.test', created_at: '2026-01-02T00:00:00Z' };
  reply = (url) => ok(url.includes('/customer-accounts') ? { accounts: [], hasNext: false } : url.endsWith('/comments') ? { comments: [newer, older] } : { ticket });
  const view = render(<TicketDetail id={ticket.id} />);
  await waitFor(() => assert.equal(view.container.querySelector('.comment-body')?.textContent, older.body));
  assert.deepEqual(requests.filter((r) => r.url.endsWith('/comments')).map((r) => r.url), [`/api/tickets/${ticket.id}/comments`]);
  const entries = view.container.querySelectorAll('.comment-history li');
  assert.equal(entries.length, 2);
  assert.match(entries[0].textContent!, /admin@example.test/);
  assert.match(entries[1].textContent!, /another@example.test/);
  assert.equal(entries[0].querySelector('time')?.getAttribute('datetime'), older.created_at);
  assert.equal(entries[1].querySelector('time')?.getAttribute('datetime'), newer.created_at);
  assert.equal(view.container.querySelector('.comment-body')?.textContent, older.body);
  assert.equal(view.container.querySelector('.comment-body img'), null);
  assert.ok(screen.getByRole('button', { name: 'Save changes' }));
  assert.ok(screen.getByRole('button', { name: 'Delete ticket' }));
  assert.equal(view.container.querySelectorAll('.comment-history button').length, 0);
});

test('administrator comment history shows both author roles in stable chronology without losing comment controls', async () => {
  const time = '2026-01-01T00:00:00Z';
  const customer = { id: 'b', body: 'Customer update', administrator_name: null, customer_name: 'owner@example.test', created_at: time };
  const admin = { id: 'a', body: 'Administrator reply', administrator_name: 'admin@example.test', customer_name: null, created_at: time };
  reply = () => ok({ comments: [customer, admin] });
  const view = render(<TicketComments id={ticket.id} />);
  await waitFor(() => assert.equal(view.container.querySelectorAll('.comment-history li').length, 2));
  const entries = view.container.querySelectorAll('.comment-history li');
  assert.match(entries[0].textContent!, /Administrator: admin@example.test/);
  assert.match(entries[1].textContent!, /Customer: owner@example.test/);
  assert.equal(entries[0].querySelector('time')?.getAttribute('datetime'), time);
  assert.equal(entries[1].querySelector('.comment-body')?.textContent, 'Customer update');
  assert.ok(screen.getByRole('button', { name: 'Add comment' }));
  assert.equal(view.container.querySelectorAll('.comment-history button').length, 0);
});

test('comment entry validates trimmed bounds, posts only body and refreshes history', async () => {
  const comment = { id: 'first', body: 'A note', administrator_name: 'admin@example.test', created_at: '2026-01-01T00:00:00Z' };
  let created = false;
  reply = (_url, init) => {
    if (init?.method === 'POST') { created = true; return ok({ comment }); }
    return ok({ comments: created ? [comment] : [] });
  };
  render(<TicketComments id={ticket.id} />);
  assert.ok(await screen.findByText('No comments yet.'));
  const input = screen.getByLabelText('Add a comment') as HTMLTextAreaElement;
  assert.equal(input.maxLength, 5000);
  fireEvent.change(input, { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests.some((r) => r.init?.method === 'POST'), false);
  fireEvent.change(input, { target: { value: 'x'.repeat(5001) } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests.some((r) => r.init?.method === 'POST'), false);
  fireEvent.change(input, { target: { value: ' A note ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByText('Comment added.'));
  assert.ok(await screen.findByText('A note'));
  assert.equal(input.value, '');
  const post = requests.find((r) => r.init?.method === 'POST')!;
  assert.equal(post.url, `/api/tickets/${ticket.id}/comments`);
  assert.deepEqual(JSON.parse(post.init?.body as string), { body: 'A note' });
  assert.equal(requests.filter((r) => r.url.endsWith('/comments') && !r.init?.method).length, 2);
});

test('comment load and submit failures provide accessible retry without losing the draft', async () => {
  let failLoad = true;
  let failPost = true;
  reply = (_url, init) => init?.method === 'POST'
    ? (failPost ? { ok: false, status: 500 } : ok({ comment: { id: 'c' } }))
    : (failLoad ? { ok: false, status: 500 } : ok({ comments: [] }));
  render(<TicketComments id={ticket.id} />);
  assert.ok(await screen.findByRole('alert'));
  failLoad = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry comments' }));
  assert.ok(await screen.findByText('No comments yet.'));
  fireEvent.change(screen.getByLabelText('Add a comment'), { target: { value: 'Keep this draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal((screen.getByLabelText('Add a comment') as HTMLTextAreaElement).value, 'Keep this draft');
  failPost = false;
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByText('Comment added.'));
});

test('customer list uses bounded pagination, progress labels and customer-only navigation', async () => {
  reply = () => ok({ tickets: [ticket], page: 1, pageSize: 20, total: 21, totalPages: 2 });
  const view = render(<CustomerTicketListView />);
  assert.equal((await screen.findByRole('link', { name: ticket.subject })).getAttribute('href'), `/customer/tickets/${ticket.id}`);
  assert.equal(screen.getByRole('link', { name: 'Submit an issue' }).getAttribute('href'), '/customer/tickets/new');
  assert.match(view.container.textContent!, /Open · Normal/);
  assert.equal(requests[0].url, '/api/customer/tickets?page=1&pageSize=20');
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  await waitFor(() => assert.equal(requests.at(-1)?.url, '/api/customer/tickets?page=2&pageSize=20'));
  await waitFor(() => assert.equal((screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement).disabled, true));
  assert.equal(view.container.querySelector('select, [name="status"], [name="priority"]'), null);
});

test('customer list empty and failed states do not show stale ticket data and allow retry', async () => {
  reply = () => ok({ tickets: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const view = render(<CustomerTicketListView />);
  assert.ok(await screen.findByText('No tickets on this page.'));
  assert.equal((screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement).disabled, true);
  view.unmount();
  reply = () => ({ ok: false, status: 500 });
  render(<CustomerTicketListView />);
  assert.ok(await screen.findByRole('alert'));
  reply = () => ok({ tickets: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  assert.ok(await screen.findByText('No tickets on this page.'));
});

test('customer detail hides inaccessible tickets without revealing their contents', async () => {
  reply = () => ({ ok: false, status: 404 });
  const view = render(<CustomerTicketDetail id={ticket.id} />);
  assert.ok(await screen.findByText('Ticket not found or unavailable.'));
  assert.equal(requests[0].url, `/api/customer/tickets/${ticket.id}`);
  assert.doesNotMatch(view.container.textContent!, /Campaign issue|Needs help|Ada/);
  assert.equal(requests.some((r) => r.url.endsWith('/comments')), false);
  assert.equal(view.container.querySelector('form'), null);
});

test('customer detail renders chronological mixed-author comments, progress and no admin controls', async () => {
  const older = { id: 'a', body: '<script>alert(1)</script>', administrator_name: 'admin@example.test', customer_name: null, created_at: '2026-01-01T00:00:00Z' };
  const newer = { id: 'b', body: 'My update', administrator_name: null, customer_name: 'owner@example.test', created_at: '2026-01-02T00:00:00Z' };
  reply = (url) => ok(url.endsWith('/comments') ? { comments: [newer, older] } : { ticket });
  const view = render(<CustomerTicketDetail id={ticket.id} />);
  await waitFor(() => assert.equal(view.container.querySelectorAll('.comment-history li').length, 2));
  assert.equal(requests.find((r) => r.url.endsWith('/comments'))?.url, `/api/customer/tickets/${ticket.id}/comments`);
  assert.match(view.container.textContent!, /Status: Open · Priority: Normal/);
  const entries = view.container.querySelectorAll('.comment-history li');
  assert.match(entries[0].textContent!, /Administrator: admin@example.test/);
  assert.match(entries[1].textContent!, /Customer: owner@example.test/);
  assert.equal(entries[0].querySelector('time')?.getAttribute('datetime'), older.created_at);
  assert.equal(entries[0].querySelector('.comment-body')?.textContent, older.body);
  assert.equal(entries[0].querySelector('script'), null);
  assert.equal(view.container.querySelector('[name="status"], [name="priority"], [name="customer_id"]'), null);
  assert.doesNotMatch(view.container.textContent!, /Edit ticket|Delete ticket|Link customer account|Save changes/);
});

test('customer comments validate, post only the body, refresh and preserve a failed draft', async () => {
  let created = false;
  const comment = { id: 'c', body: 'Follow up', customer_name: 'owner@example.test', administrator_name: null, created_at: '2026-01-03T00:00:00Z' };
  reply = (url, init) => url.endsWith('/comments') ? (init?.method === 'POST'
    ? (created ? ok({ comment }) : { ok: false, status: 500 }) : ok({ comments: created ? [comment] : [] })) : ok({ ticket });
  render(<CustomerTicketDetail id={ticket.id} />);
  assert.ok(await screen.findByText('No comments yet.'));
  const input = screen.getByLabelText('Add a comment') as HTMLTextAreaElement;
  assert.equal(input.maxLength, 5000);
  fireEvent.change(input, { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests.some((r) => r.init?.method === 'POST'), false);
  fireEvent.change(input, { target: { value: ' Follow up ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.match((await screen.findByRole('alert')).textContent!, /Unable to add comment/);
  assert.equal(input.value, ' Follow up ');
  created = true;
  fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
  assert.ok(await screen.findByText('Follow up'));
  assert.equal(input.value, '');
  const posts = requests.filter((r) => r.init?.method === 'POST');
  assert.equal(posts[1].url, `/api/customer/tickets/${ticket.id}/comments`);
  assert.equal(posts[1].init?.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(posts[1].init?.body as string), { body: 'Follow up' });
});

test('comment ownership loss removes ticket data and sign-out calls only customer session endpoint', async () => {
  reply = (url) => url.endsWith('/comments') ? { ok: false, status: 404 } : ok({ ticket });
  const view = render(<CustomerTicketDetail id={ticket.id} />);
  assert.ok(await screen.findByText('Ticket not found or unavailable.'));
  assert.doesNotMatch(view.container.textContent!, /Campaign issue|Needs help/);
  view.unmount();
  reply = () => ok({ ok: true });
  const originalWindow = globalThis.window;
  const destinations: string[] = [];
  Object.assign(globalThis, { window: { location: { assign: (path: string) => destinations.push(path) } } });
  try {
    render(<CustomerSignOutButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => assert.deepEqual(destinations, ['/customer/sign-in']), { container: dom.window.document });
  } finally { Object.assign(globalThis, { window: originalWindow }); }
  assert.equal(requests.at(-1)?.url, '/api/customer/sign-out');
  assert.equal(requests.at(-1)?.init?.method, 'POST');
  assert.equal(requests.at(-1)?.init?.credentials, 'same-origin');
});
