import React from 'react';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test/submit-campaign' });
Object.assign(globalThis, { window: dom.window, self: dom.window, document: dom.window.document,
  FormData: dom.window.FormData, HTMLElement: dom.window.HTMLElement, MutationObserver: dom.window.MutationObserver });
const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react');
const { default: CampaignSubmissionForm } = await import('../src/app/submit-campaign/submission-form');
const { boundedCampaignParameters } = await import('../src/app/submit-campaign/parameters');
afterEach(() => { cleanup(); globalThis.fetch = undefined as unknown as typeof fetch; });

const dimensions = { source: 'newsletter', medium: 'email', campaign: 'spring' };
function fillEmail(value = ' PERSON@EXAMPLE.TEST ') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value } });
}

test('query parameters are bounded, ambiguous or invalid values are editable empty fields', () => {
  const params = boundedCampaignParameters({ source: '  Newsletter  ', medium: ['first', 'second'], campaign: 'x'.repeat(201) });
  assert.deepEqual(params, { source: 'Newsletter', medium: '', campaign: '' });
  assert.deepEqual(boundedCampaignParameters({ source: 'a\nb', medium: undefined, campaign: 'x'.repeat(200) }),
    { source: '', medium: '', campaign: 'x'.repeat(200) });
  const view = render(<CampaignSubmissionForm parameters={params} />);
  assert.equal((screen.getByLabelText('Source') as HTMLInputElement).value, 'Newsletter');
  assert.equal((screen.getByLabelText('Medium') as HTMLInputElement).value, '');
  assert.equal((screen.getByLabelText('Campaign') as HTMLInputElement).value, '');
  assert.deepEqual(Array.from(view.container.querySelectorAll('input')).map(input => [input.name, input.maxLength]),
    [['email', 320], ['source', 200], ['medium', 200], ['campaign', 200]]);
});

test('validated form sends only email and bounded first-party dimensions to POST and acknowledges without records', async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    return { status: 202, ok: true, json: async () => ({ acknowledged: true, lead: { email: 'private@example.test' } }) } as Response;
  }) as typeof fetch;
  const view = render(<CampaignSubmissionForm parameters={dimensions} />);
  fillEmail();
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  assert.match((await screen.findByRole('status')).textContent!, /Submission received/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/attribution-leads');
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(requests[0].init.credentials, 'same-origin');
  assert.deepEqual(requests[0].init.headers, { 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(requests[0].init.body as string), { email: 'person@example.test', ...dimensions });
  assert.doesNotMatch(view.container.textContent!, /private@example.test|lead/);
});

test('missing or invalid fields report accessible validation without sending a request', async () => {
  const requests: string[] = [];
  globalThis.fetch = (async (url: string) => { requests.push(url); return { status: 202 } as Response; }) as typeof fetch;
  render(<CampaignSubmissionForm parameters={{ ...dimensions, medium: '' }} />);
  fillEmail('not-an-email');
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  assert.match((await screen.findByRole('alert')).textContent!, /valid email/);
  fillEmail('person@example.test');
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  assert.match(screen.getByRole('alert').textContent!, /complete all campaign fields/);
  assert.deepEqual(requests, []);
  fireEvent.change(screen.getByLabelText('Medium'), { target: { value: 'email' } });
  assert.equal((screen.getByLabelText('Email') as HTMLInputElement).value, 'person@example.test');
});

test('pending disables duplicate submissions; throttling, server validation and network errors retain draft', async () => {
  let resolve!: (value: Response) => void;
  const requests: RequestInit[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    requests.push(init);
    return new Promise<Response>(done => { resolve = done; });
  }) as typeof fetch;
  render(<CampaignSubmissionForm parameters={dimensions} />);
  fillEmail('person@example.test');
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  assert.match(screen.getByRole('status').textContent!, /Submitting your information/);
  assert.equal((screen.getByRole('button', { name: 'Submitting…' }) as HTMLButtonElement).disabled, true);
  fireEvent.submit(screen.getByRole('button', { name: 'Submitting…' }).closest('form')!);
  assert.equal(requests.length, 1);
  resolve({ status: 429 } as Response);
  assert.match((await screen.findByRole('alert')).textContent!, /Too many submissions/);
  await waitFor(() => assert.equal((screen.getByRole('button', { name: 'Submit campaign' }) as HTMLButtonElement).disabled, false));
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  resolve({ status: 400 } as Response);
  await waitFor(() => assert.match(screen.getByRole('alert').textContent!, /Check your email/));
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  resolve({ status: 500 } as Response);
  await waitFor(() => assert.match(screen.getByRole('alert').textContent!, /Unable to submit/));
  globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
  fireEvent.click(screen.getByRole('button', { name: 'Submit campaign' }));
  await waitFor(() => assert.match(screen.getByRole('alert').textContent!, /Unable to submit/));
  assert.equal((screen.getByLabelText('Email') as HTMLInputElement).value, 'person@example.test');
});
