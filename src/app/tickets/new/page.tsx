import Link from 'next/link';
import { pageAdministrator } from '@/lib/server/auth';
import TicketForm from '../ticket-form';

export default async function NewTicketPage() {
  await pageAdministrator();
  return <section aria-labelledby="new-ticket-title">
    <Link href="/tickets">← All tickets</Link>
    <h1 id="new-ticket-title">Create ticket</h1>
    <TicketForm />
  </section>;
}
