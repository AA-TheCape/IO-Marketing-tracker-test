import React from 'react';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test/attribution' });
Object.assign(globalThis, { window: dom.window, self: dom.window, document: dom.window.document,
  HTMLElement: dom.window.HTMLElement, MutationObserver: dom.window.MutationObserver });
const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react');
const { AuthProvider } = await import('../src/components/auth-provider');
const { default: AttributionPage } = await import('../src/app/(protected)/attribution/page');
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) }) as Response;
const lead = (n: number) => ({ id: `lead-${n}`, campaign: 'spring', source: 'newsletter', medium: 'email', submittedAt: '2026-01-01T00:00:00.000Z' });
const order = (status: 'matched' | 'unattributed', n: number) => ({ id: `order-${n}`, shopDomain: 'example.myshopify.com', shopifyOrderId: String(n),
  orderCreatedAt: '2026-01-02T00:00:00.000Z', status, attributionLeadId: status === 'matched' ? 'lead-1' : null, campaign: status === 'matched' ? 'spring' : null });
const calls: string[] = [];
let reply: (url: string) => Promise<Response>;
function mount() { return render(<AuthProvider><AttributionPage /></AuthProvider>); }
afterEach(() => { cleanup(); globalThis.fetch = undefined as unknown as typeof fetch; });

function setup(handler: (url: string) => Promise<Response>) {
  calls.length = 0;
  reply = handler;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    assert.equal(init?.credentials, 'same-origin');
    assert.equal(init?.cache, 'no-store');
    calls.push(url);
    if (url === '/api/auth/session') return ok({ administratorId: 'admin' });
    return reply(url);
  }) as typeof fetch;
}

test('paginates captured leads and order outcomes independently using bounded authenticated reporting APIs', async () => {
  setup(async url => {
    if (url.startsWith('/api/admin/attribution/leads')) return ok(url.includes('page=2') ? [lead(21)] : Array.from({ length: 20 }, (_, i) => lead(i + 1)));
    if (url.startsWith('/api/admin/attribution/orders')) return ok(url.includes('page=2') ? [order('unattributed', 21)] : Array.from({ length: 20 }, (_, i) => order('matched', i + 1)));
    return ok([{ campaign: 'spring', placedOrderCount: 20 }]);
  });
  mount();
  await screen.findAllByText('newsletter');
  await waitFor(() => assert.equal(screen.getAllByText('Matched').length, 20));
  assert.match(screen.getByText(/include orders later cancelled or refunded/).textContent!, /not paid-order counts or revenue/);
  assert.equal(screen.getByText('Placed-order count').tagName, 'TH');
  await waitFor(() => assert.equal(screen.getByRole('region', { name: 'Campaign placed-order counts' }).querySelector('tbody td')?.textContent, '20'));
  fireEvent.click(screen.getByRole('button', { name: 'Next captured leads' }));
  await waitFor(() => assert.ok(calls.includes('/api/admin/attribution/leads?page=2&pageSize=20')));
  assert.equal(calls.filter(url => url.startsWith('/api/admin/attribution/orders')).length, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Next shopify order outcomes' }));
  await screen.findByText('Unattributed');
  assert.ok(calls.includes('/api/admin/attribution/orders?page=2&pageSize=20'));
  assert.equal((screen.getByRole('button', { name: 'Next shopify order outcomes' }) as HTMLButtonElement).disabled, true);
  fireEvent.click(screen.getByRole('button', { name: 'Previous shopify order outcomes' }));
  await screen.findAllByText('Matched');
  assert.ok(calls.filter(url => url === '/api/admin/attribution/orders?page=1&pageSize=20').length >= 2);
});

test('campaign placed-order counts have independent pagination and a labelled empty next page', async () => {
  setup(async url => {
    if (url.startsWith('/api/admin/attribution/campaign-counts')) return ok(url.includes('page=2') ? [] :
      Array.from({ length: 20 }, (_, i) => ({ campaign: `campaign-${i}`, placedOrderCount: i + 1 })));
    return ok([]);
  });
  mount();
  await screen.findByText('campaign-0');
  fireEvent.click(screen.getByRole('button', { name: 'Next campaign placed-order counts' }));
  await screen.findByText('No matched placed orders on this page.');
  assert.ok(calls.includes('/api/admin/attribution/campaign-counts?page=2&pageSize=20'));
  assert.equal(calls.filter(url => url.startsWith('/api/admin/attribution/leads')).length, 1);
});

test('shows independent loading, empty and error states with retry for failed reports', async () => {
  let resolveLeads!: (response: Response) => void;
  let failCounts = true;
  setup(async url => {
    if (url.startsWith('/api/admin/attribution/leads')) return new Promise<Response>(resolve => { resolveLeads = resolve; });
    if (url.startsWith('/api/admin/attribution/orders')) return ok([]);
    return failCounts ? ({ ok: false, status: 503, json: async () => ({ error: { message: 'internal details' } }) } as Response) : ok([]);
  });
  const view = mount();
  assert.ok(screen.getAllByRole('status').some(element => /Loading captured leads/.test(element.textContent ?? '')));
  assert.equal((screen.getByRole('button', { name: 'Next captured leads' }) as HTMLButtonElement).disabled, true);
  await screen.findByText('No Shopify order outcomes on this page.');
  assert.match(screen.getByRole('alert').textContent!, /Could not load campaign placed-order counts/);
  assert.doesNotMatch(view.container.textContent!, /internal details/);
  failCounts = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry campaign placed-order counts' }));
  await screen.findByText('No matched placed orders on this page.');
  resolveLeads(ok([]));
  await screen.findByText('No captured leads on this page.');
});
