'use client';

import React, { useEffect, useState, type FormEvent } from 'react';
import { ticketRequest } from './ticket-ui';

type Comment = { id: string; body: string; administrator_name: string | null; customer_name: string | null; created_at: string };

export default function TicketComments({ id }: { id: string }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    ticketRequest<{ comments: Comment[] }>(`/api/tickets/${encodeURIComponent(id)}/comments`, { signal: controller.signal })
      .then(({ comments: history }) => {
        if (!controller.signal.aborted) setComments(history);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'Unable to load comments.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    setSubmitError('');
    setSuccess('');
    if (text.length < 1 || text.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
      setSubmitError('Enter a plain-text comment between 1 and 5000 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await ticketRequest<{ comment: Comment }>(`/api/tickets/${encodeURIComponent(id)}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: text }),
      });
      setBody('');
      setSuccess('Comment added.');
      setRevision((value) => value + 1);
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Unable to add comment.');
    } finally { setSubmitting(false); }
  }

  // The API orders by creation time then ID; keep the same order even if responses arrive out of order.
  const history = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));

  return <section aria-labelledby="comments-title" className="ticket-comments">
    <h2 id="comments-title">Comments</h2>
    {loading && <p role="status">Loading comments…</p>}
    {loadError && <div role="alert"><p>{loadError}</p><button type="button" onClick={() => setRevision((value) => value + 1)}>Retry comments</button></div>}
    {!loading && !loadError && history.length === 0 && <p>No comments yet.</p>}
    <ol className="comment-history">
      {history.map((comment) => <li key={comment.id}>
        <p><strong>{comment.customer_name ? `Customer: ${comment.customer_name}` : `Administrator: ${comment.administrator_name}`}</strong> · <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString()}</time></p>
        <p className="comment-body">{comment.body}</p>
      </li>)}
    </ol>
    <form onSubmit={submit} className="ticket-form">
      <div><label htmlFor="comment-body">Add a comment</label>
        <textarea id="comment-body" value={body} onChange={(event) => { setBody(event.target.value); setSubmitError(''); setSuccess(''); }} maxLength={5000} rows={5} required aria-describedby="comment-hint" />
        <span id="comment-hint">Plain text, 1–5000 characters.</span>
      </div>
      <button type="submit" disabled={submitting || loading || !!loadError}>{submitting ? 'Adding…' : 'Add comment'}</button>
      {submitError && <p role="alert">{submitError}</p>}
      {success && <p role="status">{success}</p>}
    </form>
  </section>;
}
