'use client';

import { useState, type FormEvent } from 'react';

export default function CustomerSignInForm() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/customer/sign-in', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
      });
      // Do not display server error bodies: they may disclose account information.
      if (!response.ok) { setError('Unable to sign in. Check your credentials and try again.'); return; }
      window.location.assign('/customer/tickets');
    } catch { setError('Unable to connect. Try again.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit}>
    <label htmlFor="customer-email">Email</label>
    <input id="customer-email" name="email" type="email" autoComplete="username" required maxLength={320} />
    <label htmlFor="customer-password">Password</label>
    <input id="customer-password" name="password" type="password" autoComplete="current-password" required />
    <button disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
