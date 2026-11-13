"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "@/components/auth-provider";
import type { ApiError, ApiResponse, Campaign, CampaignInput } from "@/lib/contracts";
import { campaignFailure } from "@/lib/campaign-ui";

type Mode = "list" | "create" | "view" | "edit";
type Feedback = ReturnType<typeof campaignFailure>;
const emptyForm = { name: "", description: "" };

export default function Campaigns() {
  const { protectedFetch } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selected, setSelected] = useState<Campaign | null>(null);
  const [mode, setMode] = useState<Mode>("list");
  const [form, setForm] = useState(emptyForm);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  // protectedFetch handles expired sessions centrally; the shell hides this page on 401.
  async function request<T>(url: string, init?: RequestInit): Promise<T | null> {
    const response = await protectedFetch(url, init);
    const body: ApiResponse<T> = await response.json();
    if (!response.ok || !("data" in body)) {
      setFeedback(campaignFailure(response.status, "error" in body ? body as ApiError : null));
      return null;
    }
    return body.data;
  }

  async function refresh() {
    try {
      const records = await request<Campaign[]>("/api/campaigns");
      if (records) setCampaigns(records);
    } catch {
      setFeedback(campaignFailure(0, null));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [protectedFetch]);

  function startCreate() {
    setSelected(null);
    setForm(emptyForm);
    setFeedback(null);
    setNotice("");
    setMode("create");
  }

  async function view(id: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    setNotice("");
    try {
      const record = await request<Campaign>(`/api/campaigns/${encodeURIComponent(id)}`);
      if (record) { setSelected(record); setMode("view"); }
    } catch {
      setFeedback(campaignFailure(0, null));
    } finally {
      setBusy(false);
    }
  }

  function startEdit() {
    if (!selected) return;
    setForm({ name: selected.name, description: selected.description ?? "" });
    setFeedback(null);
    setMode("edit");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (mode !== "create" && mode !== "edit")) return;
    if (mode === "edit" && !selected) return;
    const editing = mode === "edit";
    const input: CampaignInput = { name: form.name, description: form.description.trim() || null };
    setBusy(true);
    setFeedback(null);
    setNotice("");
    try {
      const record = await request<Campaign>(editing ? `/api/campaigns/${encodeURIComponent(selected!.id)}` : "/api/campaigns", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (record) {
        setSelected(record);
        setMode("view");
        setNotice(editing ? "Campaign updated." : "Campaign created.");
        await refresh();
      }
    } catch {
      setFeedback(campaignFailure(0, null));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selected || busy || !window.confirm(`Delete campaign “${selected.name}”? This cannot be undone.`)) return;
    setBusy(true);
    setFeedback(null);
    setNotice("");
    try {
      const result = await request<{ id: string }>(`/api/campaigns/${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      if (result) {
        setSelected(null);
        setMode("list");
        setNotice("Campaign deleted.");
        await refresh();
      }
    } catch {
      setFeedback(campaignFailure(0, null));
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="campaigns-title" className="campaigns">
    <h1 id="campaigns-title">Campaigns</h1>
    <p>Create and manage campaigns. Campaigns with associated leads cannot be deleted until those leads are removed or reassigned.</p>
    {feedback && <div role="alert"><p>{feedback.message}</p>{Object.entries(feedback.fieldErrors).filter(([field]) => field !== "name" && field !== "description").map(([field, errors]) => <p key={field}>{field}: {errors.join("; ")}</p>)}</div>}
    {notice && <p role="status">{notice}</p>}
    <div className="campaign-layout">
      <section aria-labelledby="campaign-list-title">
        <h2 id="campaign-list-title">Campaign list</h2>
        <button type="button" onClick={startCreate} disabled={busy}>New campaign</button>
        {loading ? <p role="status">Loading campaigns…</p> : campaigns.length === 0 ? <p>No campaigns yet.</p> :
          <ul className="campaign-list">{campaigns.map((campaign) => <li key={campaign.id}>
            <span>{campaign.name}</span>
            <button type="button" onClick={() => void view(campaign.id)} disabled={busy}>View {campaign.name}</button>
          </li>)}</ul>}
      </section>
      {mode === "view" && selected && <section aria-labelledby="campaign-detail-title">
        <h2 id="campaign-detail-title">Campaign details</h2>
        <dl><dt>Name</dt><dd>{selected.name}</dd><dt>Description</dt><dd>{selected.description || "No description"}</dd></dl>
        <div className="campaign-actions">
          <button type="button" onClick={startEdit} disabled={busy}>Edit campaign</button>
          <button type="button" onClick={() => void remove()} disabled={busy}>Delete campaign</button>
          <button type="button" onClick={() => setMode("list")} disabled={busy}>Close</button>
        </div>
      </section>}
      {(mode === "create" || mode === "edit") && <section aria-labelledby="campaign-form-title">
        <h2 id="campaign-form-title">{mode === "create" ? "New campaign" : "Edit campaign"}</h2>
        <form onSubmit={submit} noValidate>
          <label htmlFor="campaign-name">Name (required)</label>
          <input id="campaign-name" name="name" value={form.name} maxLength={200} required disabled={busy}
            aria-invalid={!!feedback?.fieldErrors.name} aria-describedby={feedback?.fieldErrors.name ? "campaign-name-error" : undefined}
            onChange={(event) => setForm({ ...form, name: event.target.value })} />
          {feedback?.fieldErrors.name && <p id="campaign-name-error" role="alert">{feedback.fieldErrors.name.join("; ")}</p>}
          <label htmlFor="campaign-description">Description (optional)</label>
          <textarea id="campaign-description" name="description" value={form.description} maxLength={5000} disabled={busy}
            aria-invalid={!!feedback?.fieldErrors.description} aria-describedby={feedback?.fieldErrors.description ? "campaign-description-error" : undefined}
            onChange={(event) => setForm({ ...form, description: event.target.value })} />
          {feedback?.fieldErrors.description && <p id="campaign-description-error" role="alert">{feedback.fieldErrors.description.join("; ")}</p>}
          <div className="campaign-actions">
            <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save campaign"}</button>
            <button type="button" disabled={busy} onClick={() => { setFeedback(null); setMode(selected ? "view" : "list"); }}>Cancel</button>
          </div>
        </form>
      </section>}
    </div>
  </section>;
}
