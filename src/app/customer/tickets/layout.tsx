import type { ReactNode } from 'react';
import { pageCustomer } from '@/lib/server/auth';

// All customer ticket pages (including new and detail) validate the customer
// session on the server before rendering. The sign-in page lives outside here.
export default async function CustomerTicketsLayout({ children }: { children: ReactNode }) {
  await pageCustomer();
  return <>{children}</>;
}
