'use client';

import { useRef, useState, type FormEvent } from 'react';
import { validateAttributionLead, type AttributionLeadInput } from '@/lib/attribution-lead-validation';

type Dimensions = Pick<AttributionLeadInput, 'source' | 'medium' | 'campaign'>;
type Feedback = { kind: 'error' | 'success'; message: string } | null;

export default function CampaignSubmissionForm({ parameters }: { parameters: Dimensions }) {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const data = new FormData(event.currentTarget);
    const parsed = validateAttributionLead({
      email: data.get('email'), source: data.get('source'),
      medium: data.get('medium'), campaign: data.get('campaign'),
    });
    if (!parsed.ok) {
      setFeedback({ kind: 'error', message: 'Enter a valid email and complete all campaign fields (up to 200 characters each).' });
      return;
    }
    inFlight.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/attribution-leads', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.value),
      });
      if (response.status === 202) {
        setFeedback({ kind: 'success', message: 'Submission received. Thank you.' });
      } else if (response.status === 429) {
        setFeedback({ kind: 'error', message: 'Too many submissions right now. Please try again later.' });
      } else if (response.status === 400) {
        setFeedback({ kind: 'error', message: 'Check your email and campaign details, then try again.' });
      } else {
        setFeedback({ kind: 'error', message: 'Unable to submit right now. Please try again later.' });
      }
    } catch {
      setFeedback({ kind: 'error', message: 'Unable to submit right now. Please try again later.' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <form className="ticket-form" onSubmit={submit} noValidate>
    <div><label htmlFor="submission-email">Email</label><input id="submission-email" name="email" type="email" autoComplete="email" required maxLength={320} aria-describedby="submission-help" /></div>
    <p id="submission-help">Enter the email address you want to associate with this campaign.</p>
    <div><label htmlFor="submission-source">Source</label><input id="submission-source" name="source" defaultValue={parameters.source} required maxLength={200} /></div>
    <div><label htmlFor="submission-medium">Medium</label><input id="submission-medium" name="medium" defaultValue={parameters.medium} required maxLength={200} /></div>
    <div><label htmlFor="submission-campaign">Campaign</label><input id="submission-campaign" name="campaign" defaultValue={parameters.campaign} required maxLength={200} /></div>
    <button type="submit" disabled={pending}>{pending ? 'Submitting…' : 'Submit campaign'}</button>
    {pending && <p role="status">Submitting your information…</p>}
    {feedback && <p role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
  </form>;
}
