import { pageAdministrator } from '@/lib/server/auth';
import CustomerAccounts from './customer-accounts';

export default async function CustomerAccountsPage() {
  await pageAdministrator();
  return <CustomerAccounts />;
}
