'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import CustomerTicketComments from './customer-ticket-comments';
import { CustomerRequestError, customerRequest, priorityLabel, statusLabel, type CustomerTicket } from './customer-ticket-ui';

export default function CustomerTicketDetail({ id }: { id: string }) {
  const [ticket, setTicket] = useState<CustomerTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setTicket(null);
    setUnavailable(false);
    setError('');
    customerRequest<{ ticket: CustomerTicket }>(`/api/customer/tickets/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(({ ticket: found }) => { if (!controller.signal.aborted) setTicket(found); })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof CustomerRequestError && cause.status === 404) setUnavailable(true);
        else setError('Unable to load ticket. Try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]);

  const markUnavailable = useCallback(() => { setTicket(null); setUnavailable(true); }, []);

  return <section aria-labelledby="customer-detail-title">
    <Link href="/customer/tickets">← My tickets</Link>
    <h1 id="customer-detail-title">{!loading && !unavailable && !error && ticket ? ticket.subject : 'Ticket details'}</h1>
    {loading && <p role="status">Loading ticket…</p>}
    {!loading && unavailable && <p role="status">Ticket not found or unavailable.</p>}
    {!loading && error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Try again</button></div>}
    {!loading && !unavailable && !error && ticket && <>
      <p>Status: {statusLabel(ticket.status)} · Priority: {priorityLabel(ticket.priority)}</p>
      <p>Created <time dateTime={ticket.created_at}>{new Date(ticket.created_at).toLocaleString()}</time> · Updated <time dateTime={ticket.updated_at}>{new Date(ticket.updated_at).toLocaleString()}</time></p>
      <p className="comment-body">{ticket.description}</p>
      <CustomerTicketComments key={ticket.id} id={ticket.id} onUnavailable={markUnavailable} />
    </>}
  </section>;
}
