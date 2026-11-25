'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CustomerRequestError, customerRequest } from './customer-ticket-ui';

type Comment = { id: string; body: string; administrator_name: string | null; customer_name: string | null; created_at: string };

export default function CustomerTicketComments({ id, onUnavailable }: { id: string; onUnavailable: () => void }) {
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
    setComments([]);
    setLoadError('');
    customerRequest<{ comments: Comment[] }>(`/api/customer/tickets/${encodeURIComponent(id)}/comments`, { signal: controller.signal })
      .then(({ comments: history }) => { if (!controller.signal.aborted) setComments(history); })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof CustomerRequestError && cause.status === 404) onUnavailable();
        else setLoadError('Unable to load comments. Try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision, onUnavailable]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || loading || loadError) return;
    const text = body.trim();
    setSubmitError('');
    setSuccess('');
    if (text.length < 1 || text.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
      setSubmitError('Enter a plain-text comment between 1 and 5000 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await customerRequest<{ comment: Comment }>(`/api/customer/tickets/${encodeURIComponent(id)}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: text }),
      });
      setBody('');
      setSuccess('Comment added.');
      setRevision((value) => value + 1);
    } catch (cause) {
      if (cause instanceof CustomerRequestError && cause.status === 404) onUnavailable();
      else setSubmitError(cause instanceof CustomerRequestError && cause.status === 400 ? 'Check your comment and try again.' : 'Unable to add comment. Try again.');
    } finally { setSubmitting(false); }
  }

  const history = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return <section aria-labelledby="customer-comments-title" className="ticket-comments">
    <h2 id="customer-comments-title">Comments</h2>
    {loading && <p role="status">Loading comments…</p>}
    {loadError && <div role="alert"><p>{loadError}</p><button type="button" onClick={() => setRevision((n) => n + 1)}>Retry comments</button></div>}
    {!loading && !loadError && history.length === 0 && <p>No comments yet.</p>}
    {!loading && !loadError && <ol className="comment-history">{history.map((comment) => <li key={comment.id}>
      <p><strong>{comment.customer_name ? `Customer: ${comment.customer_name}` : `Administrator: ${comment.administrator_name}`}</strong> · <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString()}</time></p>
      <p className="comment-body">{comment.body}</p>
    </li>)}</ol>}
    <form onSubmit={submit} className="ticket-form">
      <div><label htmlFor="customer-comment-body">Add a comment</label>
        <textarea id="customer-comment-body" value={body} onChange={(event) => { setBody(event.target.value); setSubmitError(''); setSuccess(''); }} maxLength={5000} rows={5} required aria-describedby="customer-comment-hint" />
        <span id="customer-comment-hint">Plain text, 1–5000 characters.</span>
      </div>
      <button type="submit" disabled={submitting || loading || !!loadError}>{submitting ? 'Adding…' : 'Add comment'}</button>
      {submitError && <p role="alert">{submitError}</p>}
      {success && <p role="status">{success}</p>}
    </form>
  </section>;
}
