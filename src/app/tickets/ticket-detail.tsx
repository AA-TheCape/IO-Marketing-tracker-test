'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import TicketForm from './ticket-form';
import TicketComments from './ticket-comments';
import TicketCustomerLink from './ticket-customer-link';
import { ticketRequest, type Ticket } from './ticket-ui';

export default function TicketDetail({ id }: { id: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    ticketRequest<{ ticket: Ticket }>(`/api/tickets/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setTicket(data.ticket); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) { setTicket(null); setError(cause instanceof Error ? cause.message : 'Unable to load ticket.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]);

  async function remove() {
    if (!ticket || !window.confirm(`Delete ticket “${ticket.subject}”? This removes it from ordinary ticket views.`)) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await ticketRequest<{ ticket: Ticket }>(`/api/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      window.location.assign('/tickets');
    } catch (cause) { setDeleteError(cause instanceof Error ? cause.message : 'Unable to delete ticket.'); }
    finally { setDeleting(false); }
  }

  return <section aria-labelledby="detail-title">
    <Link href="/tickets">← All tickets</Link>
    <h1 id="detail-title">{ticket?.subject ?? 'Ticket details'}</h1>
    {loading && <p role="status">Loading ticket…</p>}
    {!loading && error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Try again</button></div>}
    {!loading && ticket && <>
      <p>Created {new Date(ticket.created_at).toLocaleString()} · Updated {new Date(ticket.updated_at).toLocaleString()}</p>
      <h2>Edit ticket</h2>
      <TicketForm key={ticket.id} ticket={ticket} onSaved={setTicket} />
      <TicketCustomerLink ticket={ticket} onSaved={setTicket} />
      <section aria-labelledby="delete-title" className="danger-zone">
        <h2 id="delete-title">Delete ticket</h2>
        <p>Deleted tickets will no longer appear in the list or detail views.</p>
        <button type="button" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : 'Delete ticket'}</button>
        {deleteError && <p role="alert">{deleteError}</p>}
      </section>
      <TicketComments key={`comments-${ticket.id}`} id={ticket.id} />
    </>}
  </section>;
}
