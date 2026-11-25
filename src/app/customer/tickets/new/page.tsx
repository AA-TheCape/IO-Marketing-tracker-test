import Link from 'next/link';
import { pageCustomer } from '@/lib/server/auth';
import CustomerTicketForm from './customer-ticket-form';

export default async function NewCustomerTicketPage() {
  await pageCustomer();
  return <section aria-labelledby="new-customer-ticket-title">
    <Link href="/customer/tickets">← My tickets</Link>
    <h1 id="new-customer-ticket-title">Submit an issue</h1>
    <CustomerTicketForm />
  </section>;
}
