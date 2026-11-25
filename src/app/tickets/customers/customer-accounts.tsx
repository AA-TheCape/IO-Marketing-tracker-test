'use client';

import React, { useEffect, useState, type FormEvent } from 'react';

type Account = { id: string; email: string; created_at: string };
type AccountList = { accounts: Account[]; page: number; hasNext: boolean };

async function accountRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init });
  if (response.status === 401) {
    window.location.assign('/sign-in');
    throw new Error('Your session has expired. Sign in again.');
  }
  if (!response.ok) {
    throw new Error(response.status === 409 ? 'Customer email already exists.' :
      response.status === 400 ? 'Check the email and password (12 characters minimum; 1024 bytes maximum).' :
        response.status === 404 ? 'Customer account not found.' : 'Request failed. Try again.');
  }
  return response.json() as Promise<T>;
}

export default function CustomerAccounts() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<AccountList | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [rotating, setRotating] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    accountRequest<AccountList>(`/api/admin/customer-accounts?page=${page}`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setList(result); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) { setList(null); setLoadError(cause instanceof Error ? cause.message : 'Unable to load accounts.'); } });
    return () => controller.abort();
  }, [page, revision]);

  async function provision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setError(''); setSuccess('');
    try {
      await accountRequest('/api/admin/customer-accounts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fields.get('email'), password: fields.get('password') }),
      });
      form.reset();
      setPage(1); setRevision((n) => n + 1);
      setSuccess('Account created. Share the supplied credential privately outside this app.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create account.'); }
    finally { setBusy(false); }
  }

  async function rotate(event: FormEvent<HTMLFormElement>, account: Account) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get('password');
    setRotating(account.id); setError(''); setSuccess('');
    try {
      await accountRequest(`/api/admin/customer-accounts/${account.id}/credential`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      });
      form.reset();
      setSuccess(`Credential rotated for ${account.email}; previous customer sessions revoked. Share the new credential privately outside this app.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to rotate credential.'); }
    finally { setRotating(null); }
  }

  return <section aria-labelledby="accounts-title">
    <h1 id="accounts-title">Customer accounts</h1>
    <p>Provision customers here; there is no registration or email delivery. Choose a strong credential and share it through an authorized channel outside this app. Passwords are never displayed again. Rotation signs out existing customer sessions.</p>
    <h2>Provision customer</h2>
    <form className="ticket-form" onSubmit={provision}>
      <div><label htmlFor="account-email">Email</label><input id="account-email" name="email" type="email" required maxLength={320} autoComplete="off" /></div>
      <div><label htmlFor="account-password">Initial password</label><input id="account-password" name="password" type="password" required minLength={12} autoComplete="new-password" /></div>
      <button type="submit" disabled={busy || rotating !== null}>{busy ? 'Creating…' : 'Create customer account'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {success && <p role="status">{success}</p>}
    <h2>Existing accounts</h2>
    {loadError && <div role="alert"><p>{loadError}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Retry accounts</button></div>}
    {!list && !loadError && <p role="status">Loading accounts…</p>}
    {list && (list.accounts.length === 0 ? <p>No accounts on this page.</p> :
      <ul className="ticket-results">{list.accounts.map((account) => <li key={account.id}>
        <strong>{account.email}</strong>
        <form className="filters" onSubmit={(event) => rotate(event, account)}>
          <div><label htmlFor={`rotation-${account.id}`}>New password for {account.email}</label>
            <input id={`rotation-${account.id}`} name="password" type="password" required minLength={12} autoComplete="new-password" /></div>
          <button type="submit" disabled={busy || rotating !== null}>{rotating === account.id ? 'Rotating…' : 'Rotate credential'}</button>
        </form>
      </li>)}</ul>)}
    {list && <nav aria-label="Customer account pages" className="heading-row">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous page</button>
      <span>Page {page}</span>
      <button type="button" disabled={!list.hasNext} onClick={() => setPage(page + 1)}>Next page</button>
    </nav>}
  </section>;
}
