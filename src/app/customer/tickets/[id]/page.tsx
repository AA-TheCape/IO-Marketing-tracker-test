import { pageCustomer } from '@/lib/server/auth';
import CustomerTicketDetail from '../customer-ticket-detail';

export default async function CustomerTicketPage({ params }: { params: Promise<{ id: string }> }) {
  await pageCustomer();
  const { id } = await params;
  return <CustomerTicketDetail key={id} id={id} />;
}
