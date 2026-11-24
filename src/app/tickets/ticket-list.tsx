'use client';

import Link from 'next/link';
import React, { useEffect, useState, type FormEvent } from 'react';
import { priorities, priorityLabel, statuses, statusLabel, ticketQuery, ticketRequest, type TicketList } from './ticket-ui';

const initialFilters = { search: '', status: '', priority: '', page: 1 };

export default function TicketListView() {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [result, setResult] = useState<TicketList | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    ticketRequest<TicketList>(`/api/tickets?${ticketQuery(filters)}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) { setResult(null); setError(cause instanceof Error ? cause.message : 'Unable to load tickets.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, revision]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({ ...draft, page: 1 });
  }

  return <section aria-labelledby="tickets-title">
    <div className="heading-row"><h1 id="tickets-title">Tickets</h1><Link href="/tickets/new">Create ticket</Link></div>
    <form onSubmit={apply} className="filters" aria-label="Filter tickets">
      <div><label htmlFor="ticket-search">Search tickets</label><input id="ticket-search" type="search" maxLength={100} value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="Customer, subject or description" /></div>
      <div><label htmlFor="filter-status">Status</label><select id="filter-status" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option value="">All statuses</option>{statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
      <div><label htmlFor="filter-priority">Priority</label><select id="filter-priority" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}><option value="">All priorities</option>{priorities.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
      <button type="submit">Apply filters</button>
    </form>
    {loading && <p role="status">Loading tickets…</p>}
    {!loading && error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Try again</button></div>}
    {!loading && !error && result && <>
      {result.tickets.length === 0 ? <p role="status">No tickets match these filters.</p> : <>
        <p role="status">{result.total} ticket{result.total === 1 ? '' : 's'} found. Page {result.page} of {result.totalPages}.</p>
        <ul className="ticket-results">{result.tickets.map((ticket) => <li key={ticket.id}>
          <Link href={`/tickets/${ticket.id}`}>{ticket.subject}</Link>
          <span>{ticket.customer_name} · {statusLabel(ticket.status)} · {priorityLabel(ticket.priority)}</span>
        </li>)}</ul>
      </>}
      <nav aria-label="Ticket pages" className="heading-row">
        <button type="button" disabled={result.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Previous page</button>
        <button type="button" disabled={result.page >= result.totalPages || result.page >= 10000} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Next page</button>
      </nav>
    </>}
  </section>;
}
