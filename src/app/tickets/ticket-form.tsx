'use client';

import React, { useState, type FormEvent } from 'react';
import { priorities, statuses, ticketRequest, type Ticket } from './ticket-ui';
import type { TicketInput } from '@/lib/server/ticket-validation';

export default function TicketForm({ ticket, onSaved }: { ticket?: Ticket; onSaved?: (ticket: Ticket) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const phone = String(data.get('customer_phone') ?? '').trim();
    const body: TicketInput = {
      customer_name: String(data.get('customer_name') ?? '').trim(),
      customer_email: String(data.get('customer_email') ?? '').trim(),
      customer_phone: phone || null,
      subject: String(data.get('subject') ?? '').trim(),
      description: String(data.get('description') ?? '').trim(),
      status: data.get('status') as TicketInput['status'],
      priority: data.get('priority') as TicketInput['priority'],
    };
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await ticketRequest<{ ticket: Ticket }>(ticket ? `/api/tickets/${ticket.id}` : '/api/tickets', {
        method: ticket ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (ticket) { onSaved?.(response.ticket); setSuccess('Ticket saved.'); }
      else window.location.assign(`/tickets/${response.ticket.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save ticket.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="ticket-form">
    <div><label htmlFor="customer-name">Customer name</label><input id="customer-name" name="customer_name" required maxLength={200} defaultValue={ticket?.customer_name} /></div>
    <div><label htmlFor="customer-email">Customer email</label><input id="customer-email" name="customer_email" type="email" required maxLength={320} defaultValue={ticket?.customer_email} /></div>
    <div><label htmlFor="customer-phone">Customer phone (optional)</label><input id="customer-phone" name="customer_phone" type="tel" maxLength={50} defaultValue={ticket?.customer_phone ?? ''} /></div>
    <div><label htmlFor="ticket-subject">Subject</label><input id="ticket-subject" name="subject" required maxLength={200} defaultValue={ticket?.subject} /></div>
    <div><label htmlFor="ticket-description">Description</label><textarea id="ticket-description" name="description" required maxLength={10000} rows={7} defaultValue={ticket?.description} /></div>
    <div><label htmlFor="ticket-status">Status</label><select id="ticket-status" name="status" defaultValue={ticket?.status ?? 'open'}>{statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
    <div><label htmlFor="ticket-priority">Priority</label><select id="ticket-priority" name="priority" defaultValue={ticket?.priority ?? 'normal'}>{priorities.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
    <button type="submit" disabled={busy}>{busy ? 'Saving…' : ticket ? 'Save changes' : 'Create ticket'}</button>
    {error && <p role="alert">{error}</p>}
    {success && <p role="status">{success}</p>}
  </form>;
}
