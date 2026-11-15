import { pageAdministrator } from '@/lib/server/auth';
import TicketDetail from '../ticket-detail';

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  await pageAdministrator();
  const { id } = await params;
  return <TicketDetail id={id} />;
}
