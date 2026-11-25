'use client';

import { useState } from 'react';

export default function CustomerSignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/customer/sign-out', { method: 'POST', credentials: 'same-origin' });
      if (!response.ok) { setError('Unable to sign out. Try again.'); return; }
      window.location.assign('/customer/sign-in');
    } catch { setError('Unable to sign out. Try again.'); }
    finally { setBusy(false); }
  }
  return <><button type="button" disabled={busy} onClick={signOut}>{busy ? 'Signing out…' : 'Sign out'}</button>{error && <span role="alert">{error}</span>}</>;
}
