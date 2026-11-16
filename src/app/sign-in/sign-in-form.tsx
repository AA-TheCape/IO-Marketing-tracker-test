'use client';

import { useState, type FormEvent } from 'react';

export default function SignInForm() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch('/api/admin/sign-in', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
      });
      if (!response.ok) { setError('Unable to sign in. Check your credentials and try again.'); return; }
      window.location.assign('/tickets');
    } catch { setError('Unable to connect. Try again.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit}>
    <label htmlFor="admin-email">Email</label>
    <input id="admin-email" name="email" type="email" autoComplete="username" required maxLength={320} />
    <label htmlFor="admin-password">Password</label>
    <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
    <button disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
