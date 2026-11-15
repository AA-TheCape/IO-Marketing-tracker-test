import { pageAdministrator } from '@/lib/server/auth';
import TicketListView from './ticket-list';

export default async function TicketsPage() {
  await pageAdministrator();
  return <TicketListView />;
}
