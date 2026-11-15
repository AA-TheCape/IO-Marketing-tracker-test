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
const { ticketQuery } = await import('../src/app/tickets/ticket-ui');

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
  reply = (_url, init) => ok({ ticket });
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
  reply = (_url, init) => init?.method === 'DELETE' ? { ok: false, status: 500 } : ok({ ticket });
  fireEvent.click(screen.getByRole('button', { name: 'Delete ticket' }));
  assert.ok(await screen.findByRole('alert'));
  assert.equal(requests.at(-1)?.init?.method, 'DELETE');
});
