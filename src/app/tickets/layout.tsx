import type { ReactNode } from 'react';
import Link from 'next/link';
import { pageAdministrator } from '@/lib/server/auth';
import SignOutButton from './sign-out-button';

export default async function TicketsLayout({ children }: { children: ReactNode }) {
  const admin = await pageAdministrator();
  return <>
    <nav aria-label="Administrator navigation">
      <span>Signed in as {admin.email}</span> <Link href="/campaigns">Campaigns</Link> <Link href="/leads">Leads</Link> <Link href="/tickets">Tickets</Link> <Link href="/tickets/customers">Customer accounts</Link> <SignOutButton />
    </nav>
    {children}
  </>;
}
