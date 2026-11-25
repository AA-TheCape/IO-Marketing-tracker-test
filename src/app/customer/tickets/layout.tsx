import type { ReactNode } from 'react';
import Link from 'next/link';
import { pageCustomer } from '@/lib/server/auth';
import CustomerSignOutButton from './sign-out-button';

// All customer ticket pages (including new and detail) validate the customer
// session on the server before rendering. The sign-in page lives outside here.
export default async function CustomerTicketsLayout({ children }: { children: ReactNode }) {
  const customer = await pageCustomer();
  return <>
    <nav aria-label="Customer navigation">
      <span>Signed in as {customer.email}</span> <Link href="/customer/tickets">My tickets</Link> <Link href="/customer/tickets/new">Submit an issue</Link> <CustomerSignOutButton />
    </nav>
    {children}
  </>;
}
