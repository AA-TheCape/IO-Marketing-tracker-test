'use client';

import { useState, type FormEvent } from 'react';
import type { TicketInput } from '@/lib/server/ticket-validation';

type Submission = Pick<TicketInput, 'customer_name' | 'customer_email' | 'customer_phone' | 'subject' | 'description'>;

export default function CustomerTicketForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const phone = String(data.get('customer_phone') ?? '').trim();
    const body: Submission = {
      customer_name: String(data.get('customer_name') ?? '').trim(),
      customer_email: String(data.get('customer_email') ?? '').trim(),
      customer_phone: phone || null,
      subject: String(data.get('subject') ?? '').trim(),
      description: String(data.get('description') ?? '').trim(),
    };
    setError('');
    if (!body.customer_name || !body.customer_email || !body.subject || !body.description) {
      setError('Complete the required fields and try again.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/customer/tickets', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        window.location.assign('/customer/sign-in');
        return;
      }
      if (!response.ok) {
        setError(response.status === 400 ? 'Check the ticket information and try again.' : 'Unable to submit your issue. Try again.');
        return;
      }
      const result: { ticket: { id: string } } = await response.json();
      window.location.assign(`/customer/tickets/${result.ticket.id}`);
    } catch {
      setError('Unable to submit your issue. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="ticket-form">
    <div><label htmlFor="customer-ticket-name">Contact name</label><input id="customer-ticket-name" name="customer_name" required maxLength={200} /></div>
    <div><label htmlFor="customer-ticket-email">Contact email</label><input id="customer-ticket-email" name="customer_email" type="email" required maxLength={320} /></div>
    <div><label htmlFor="customer-ticket-phone">Contact phone (optional)</label><input id="customer-ticket-phone" name="customer_phone" type="tel" maxLength={50} /></div>
    <div><label htmlFor="customer-ticket-subject">Subject</label><input id="customer-ticket-subject" name="subject" required maxLength={200} /></div>
    <div><label htmlFor="customer-ticket-description">Description</label><textarea id="customer-ticket-description" name="description" required maxLength={10000} rows={7} /></div>
    <button type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit issue'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
