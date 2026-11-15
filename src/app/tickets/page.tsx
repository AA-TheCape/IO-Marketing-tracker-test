import { pageAdministrator } from '@/lib/server/auth';

export default async function TicketsPage() {
  await pageAdministrator();
  return <section aria-labelledby="tickets-title">
    <h1 id="tickets-title">Tickets</h1>
    <p>The administrator ticket workspace is being set up.</p>
  </section>;
}
