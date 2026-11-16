import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentCustomer } from '@/lib/server/auth';
import { CUSTOMER_SESSION_COOKIE } from '@/lib/server/auth-primitives.mjs';
import CustomerSignInForm from './sign-in-form';

export default async function CustomerSignInPage() {
  if (await currentCustomer((await cookies()).get(CUSTOMER_SESSION_COOKIE)?.value)) {
    redirect('/customer/tickets');
  }
  return <section aria-labelledby="customer-sign-in-title">
    <h1 id="customer-sign-in-title">Customer sign in</h1>
    <CustomerSignInForm />
  </section>;
}
