import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { currentAdministrator } from '@/lib/server/auth';
import { SESSION_COOKIE } from '@/lib/server/auth-primitives.mjs';
import SignInForm from '../../sign-in/sign-in-form';

export default async function SignInPage() {
  if (await currentAdministrator((await cookies()).get(SESSION_COOKIE)?.value)) redirect('/tickets');
  return <section aria-labelledby="sign-in-title">
    <h1 id="sign-in-title">Administrator sign in</h1>
    <SignInForm />
  </section>;
}
