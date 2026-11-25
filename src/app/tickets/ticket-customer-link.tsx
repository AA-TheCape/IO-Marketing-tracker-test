'use client';

import React, { useEffect, useState, type FormEvent } from 'react';
import { ticketRequest, type Ticket } from './ticket-ui';

type Account = { id: string; email: string };
type AccountList = { accounts: Account[]; hasNext: boolean };

export default function TicketCustomerLink({ ticket, onSaved }: { ticket: Ticket; onSaved: (ticket: Ticket) => void }) {
  const [page, setPage] = useState(1);
  const [list, setList] = useState<AccountList | null>(null);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setList(null); setLoadError(''); setSelected('');
    ticketRequest<AccountList>(`/api/admin/customer-accounts?page=${page}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setList(data); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'Unable to load accounts.'); });
    return () => controller.abort();
  }, [page, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const { ticket: updated } = await ticketRequest<{ ticket: Ticket }>(`/api/tickets/${encodeURIComponent(ticket.id)}/customer`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: selected }),
      });
      onSaved(updated);
      setSuccess('Customer account linked.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to link account.'); }
    finally { setBusy(false); }
  }

  async function clear() {
    setBusy(true); setError(''); setSuccess('');
    try {
      const { ticket: updated } = await ticketRequest<{ ticket: Ticket }>(`/api/tickets/${encodeURIComponent(ticket.id)}/customer`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: null }),
      });
      onSaved(updated);
      setSuccess('Customer account unlinked.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to unlink account.'); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="link-title">
    <h2 id="link-title">Ticket owner</h2>
    <p>Contact email is not ownership. Only an explicit link grants a customer access to this ticket.</p>
    <p>Linked customer account: {ticket.customer_id ?? 'None'}</p>
    {loadError && <div role="alert"><p>{loadError}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Retry accounts</button></div>}
    {!list && !loadError && <p role="status">Loading customer accounts…</p>}
    {list && <>
      <form onSubmit={save} className="filters">
        <div><label htmlFor="ticket-owner">Customer account (page {page})</label>
          <select id="ticket-owner" value={selected} onChange={(event) => setSelected(event.target.value)} required>
            <option value="">Select an account</option>
            {list.accounts.map((account) => <option key={account.id} value={account.id}>{account.email} ({account.id})</option>)}
          </select></div>
        <button type="submit" disabled={busy || !selected}>Link customer account</button>
      </form>
      <nav aria-label="Customer account pages" className="heading-row">
        <button type="button" disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>Previous accounts</button>
        <button type="button" disabled={!list.hasNext || busy} onClick={() => setPage(page + 1)}>Next accounts</button>
      </nav>
    </>}
    {ticket.customer_id && <button type="button" disabled={busy} onClick={clear}>Unlink customer account</button>}
    {error && <p role="alert">{error}</p>}
    {success && <p role="status">{success}</p>}
  </section>;
}
