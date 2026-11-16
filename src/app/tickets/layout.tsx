import type { ReactNode } from 'react';
import { pageAdministrator } from '@/lib/server/auth';
import SignOutButton from './sign-out-button';

export default async function TicketsLayout({ children }: { children: ReactNode }) {
  const admin = await pageAdministrator();
  return <>
    <nav aria-label="Administrator navigation">
      <span>Signed in as {admin.email}</span> <SignOutButton />
    </nav>
    {children}
  </>;
}
