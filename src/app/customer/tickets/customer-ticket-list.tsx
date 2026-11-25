'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { customerRequest, priorityLabel, statusLabel, type CustomerTicketList } from './customer-ticket-ui';

const PAGE_SIZE = 20;
const MAX_PAGE = 10000;

export default function CustomerTicketListView() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<CustomerTicketList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setResult(null);
    setError('');
    customerRequest<CustomerTicketList>(`/api/customer/tickets?page=${page}&pageSize=${PAGE_SIZE}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load your tickets. Try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, revision]);

  return <section aria-labelledby="customer-tickets-title">
    <div className="heading-row"><h1 id="customer-tickets-title">My tickets</h1><Link href="/customer/tickets/new">Submit an issue</Link></div>
    {loading && <p role="status">Loading tickets…</p>}
    {!loading && error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Try again</button></div>}
    {!loading && !error && result && <>
      {result.tickets.length === 0 ? <p role="status">No tickets on this page.</p> : <>
        <p role="status">{result.total} ticket{result.total === 1 ? '' : 's'} · Page {result.page} of {result.totalPages}</p>
        <ul className="ticket-results">{result.tickets.map((ticket) => <li key={ticket.id}>
          <Link href={`/customer/tickets/${ticket.id}`}>{ticket.subject}</Link>
          <span>{statusLabel(ticket.status)} · {priorityLabel(ticket.priority)}</span>
        </li>)}</ul>
      </>}
      <nav aria-label="My ticket pages" className="heading-row">
        <button type="button" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>Previous page</button>
        <button type="button" disabled={page >= result.totalPages || page >= MAX_PAGE} onClick={() => setPage((n) => n + 1)}>Next page</button>
      </nav>
    </>}
  </section>;
}
