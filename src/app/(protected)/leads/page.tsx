"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { LEAD_STATUSES, type ApiError, type ApiResponse, type Campaign, type Lead, type LeadCount, type LeadInput } from "@/lib/contracts";
import { countRows, leadFailure, leadListUrl, LEAD_MAX_PAGE, LEAD_PAGE_SIZE } from "@/lib/lead-ui";

type Mode = "list" | "create" | "view" | "edit";
type Feedback = ReturnType<typeof leadFailure>;
const emptyForm: LeadInput = { campaignId: "", name: "", email: "", source: "", status: "New", notes: "" };

export default function Leads() {
  const { protectedFetch } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignError, setCampaignError] = useState("");
  const [campaignLoading, setCampaignLoading] = useState(true);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState<LeadCount[]>([]);
  const [listError, setListError] = useState("");
  const [countsError, setCountsError] = useState("");
  const [countsLoading, setCountsLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [mode, setMode] = useState<Mode>("list");
  const [form, setForm] = useState<LeadInput>(emptyForm);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await protectedFetch(url, init).catch(() => { throw leadFailure(0, null); });
    const body: ApiResponse<T> | null = await response.json().catch(() => null);
    if (!response.ok || !body || !("data" in body)) {
      const error = body && "error" in body ? body as ApiError : null;
      throw leadFailure(response.status, error);
    }
    return body.data;
  }

  useEffect(() => {
    let active = true;
    setCampaignLoading(true);
    request<Campaign[]>("/api/campaigns").then((data) => {
      if (active) { setCampaigns(data); setCampaignError(""); }
    }).catch(() => { if (active) setCampaignError("Could not load campaigns. Reload the page to try again."); })
      .finally(() => { if (active) setCampaignLoading(false); });
    return () => { active = false; };
  }, [protectedFetch]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setListError("");
    setCountsError("");
    setCountsLoading(true);
    request<Lead[]>(leadListUrl({ search, campaignId: campaignFilter, status: statusFilter, page }))
      .then((data) => { if (active) setLeads(data); })
      .catch((error: Feedback) => { if (active) { setLeads([]); setListError(error?.message ?? "Could not load leads."); } })
      .finally(() => { if (active) setLoading(false); });
    request<LeadCount[]>("/api/lead-counts")
      .then((data) => { if (active) setCounts(data); })
      .catch((error: Feedback) => { if (active) { setCounts([]); setCountsError(error?.message ?? "Could not load counts."); } })
      .finally(() => { if (active) setCountsLoading(false); });
    return () => { active = false; };
  }, [protectedFetch, search, campaignFilter, statusFilter, page, revision]);

  function startCreate() {
    setSelected(null);
    setForm({ ...emptyForm, campaignId: campaignFilter || (campaigns.length === 1 ? campaigns[0].id : "") });
    setFeedback(null);
    setNotice("");
    setMode("create");
  }

  async function view(id: string) {
    if (busy) return;
    setBusy(true); setFeedback(null); setNotice("");
    try {
      const record = await request<Lead>(`/api/leads/${encodeURIComponent(id)}`);
      setSelected(record); setMode("view");
    } catch (error) { setFeedback(error as Feedback); }
    finally { setBusy(false); }
  }

  function startEdit() {
    if (!selected) return;
    setForm({ campaignId: selected.campaignId, name: selected.name, email: selected.email,
      source: selected.source, status: selected.status, notes: selected.notes ?? "" });
    setFeedback(null); setMode("edit");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (mode !== "create" && mode !== "edit") || (mode === "edit" && !selected)) return;
    const editing = mode === "edit";
    if (!form.campaignId) {
      setFeedback({ message: "Choose a campaign for this lead.", fieldErrors: { campaignId: ["Campaign is required"] } });
      return;
    }
    setBusy(true); setFeedback(null); setNotice("");
    try {
      const record = await request<Lead>(editing ? `/api/leads/${encodeURIComponent(selected!.id)}` : "/api/leads", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, notes: form.notes?.trim() || null }),
      });
      setSelected(record); setMode("view");
      setNotice(editing ? "Lead updated." : "Lead created.");
      setRevision((value) => value + 1);
    } catch (error) { setFeedback(error as Feedback); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!selected || busy || !window.confirm(`Delete lead “${selected.name}”? This cannot be undone.`)) return;
    setBusy(true); setFeedback(null); setNotice("");
    try {
      await request<{ id: string }>(`/api/leads/${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      setSelected(null); setMode("list"); setNotice("Lead deleted.");
      setRevision((value) => value + 1);
    } catch (error) { setFeedback(error as Feedback); }
    finally { setBusy(false); }
  }

  const names = new Map(campaigns.map((campaign) => [campaign.id, campaign.name]));
  const rows = countRows(campaigns, counts);
  return <section aria-labelledby="leads-title" className="leads">
    <h1 id="leads-title">Leads</h1>
    <p>Manually track leads by campaign. Converted is a lead status, not financial attribution.</p>
    {feedback && <div role="alert"><p>{feedback.message}</p>{Object.entries(feedback.fieldErrors).filter(([field]) => !["campaignId", "name", "email", "source", "notes", "status"].includes(field)).map(([field, errors]) => <p key={field}>{field}: {errors.join("; ")}</p>)}</div>}
    {notice && <p role="status">{notice}</p>}
    {campaignError && <p role="alert">{campaignError}</p>}
    <div className="lead-layout">
      <section aria-labelledby="lead-list-title">
        <h2 id="lead-list-title">Lead list</h2>
        <button type="button" onClick={startCreate} disabled={busy || campaignLoading || !!campaignError || campaigns.length === 0}>New lead</button>
        {!campaignLoading && !campaignError && campaigns.length === 0 && <p>Create a <Link href="/campaigns">campaign</Link> before adding leads.</p>}
        <form className="lead-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchDraft.trim()); }}>
          <label htmlFor="lead-search">Search name, email or source</label>
          <input id="lead-search" type="search" value={searchDraft} maxLength={100} onChange={(event) => setSearchDraft(event.target.value)} />
          <button type="submit">Search</button>
          <label htmlFor="lead-campaign-filter">Campaign</label>
          <select id="lead-campaign-filter" value={campaignFilter} onChange={(event) => { setPage(1); setCampaignFilter(event.target.value); }}>
            <option value="">All campaigns</option>
            {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
          </select>
          <label htmlFor="lead-status-filter">Status</label>
          <select id="lead-status-filter" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value); }}>
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </form>
        {listError && <p role="alert">{listError}</p>}
        {loading ? <p role="status">Loading leads…</p> : !listError && (leads.length === 0 ? <p>No leads on this page match these filters.</p> :
          <ul className="lead-list">{leads.map((lead) => <li key={lead.id}>
            <span><strong>{lead.name}</strong> — {lead.email}<br />{names.get(lead.campaignId) ?? lead.campaignId} · {lead.status}</span>
            <button type="button" disabled={busy} onClick={() => void view(lead.id)}>View {lead.name}</button>
          </li>)}</ul>)}
        <nav aria-label="Lead pages" className="lead-actions">
          <button type="button" disabled={loading || busy || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {page} · up to {LEAD_PAGE_SIZE} leads per page</span>
          <button type="button" disabled={loading || busy || !!listError || leads.length < LEAD_PAGE_SIZE || page >= LEAD_MAX_PAGE} onClick={() => setPage((value) => value + 1)}>Next</button>
        </nav>
      </section>
      <aside aria-labelledby="lead-counts-title">
        <h2 id="lead-counts-title">Counts by campaign and status</h2>
        <p>Totals across all leads, independent of search, filters and the current page.</p>
        {countsLoading ? <p role="status">Loading counts…</p> : countsError ? <p role="alert">{countsError}</p> : <div className="lead-counts"><table>
          <thead><tr><th scope="col">Campaign</th>{LEAD_STATUSES.map((status) => <th scope="col" key={status}>{status}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.campaignId}><th scope="row">{row.name}</th>{LEAD_STATUSES.map((status) => <td key={status}>{row.values[status]}</td>)}</tr>)}</tbody>
        </table></div>}
      </aside>
    </div>
    {mode === "view" && selected && <section aria-labelledby="lead-detail-title">
      <h2 id="lead-detail-title">Lead details</h2>
      <dl><dt>Name</dt><dd>{selected.name}</dd><dt>Email</dt><dd>{selected.email}</dd><dt>Source</dt><dd>{selected.source}</dd>
        <dt>Campaign</dt><dd>{names.get(selected.campaignId) ?? selected.campaignId}</dd><dt>Status</dt><dd>{selected.status}</dd>
        <dt>Notes</dt><dd>{selected.notes || "No notes"}</dd></dl>
      <div className="lead-actions"><button type="button" disabled={busy} onClick={startEdit}>Edit lead</button>
        <button type="button" disabled={busy} onClick={() => void remove()}>Delete lead</button>
        <button type="button" disabled={busy} onClick={() => setMode("list")}>Close</button></div>
    </section>}
    {(mode === "create" || mode === "edit") && <section aria-labelledby="lead-form-title">
      <h2 id="lead-form-title">{mode === "create" ? "New lead" : "Edit lead"}</h2>
      <form className="lead-form" onSubmit={submit} noValidate>
        <label htmlFor="lead-campaign">Campaign (required)</label>
        <select id="lead-campaign" name="campaignId" value={form.campaignId} required disabled={busy}
          aria-invalid={!!feedback?.fieldErrors.campaignId} aria-describedby={feedback?.fieldErrors.campaignId ? "lead-campaign-error" : undefined}
          onChange={(event) => setForm({ ...form, campaignId: event.target.value })}>
          <option value="">Select a campaign</option>
          {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
        </select>
        {feedback?.fieldErrors.campaignId && <p id="lead-campaign-error" role="alert">{feedback.fieldErrors.campaignId.join("; ")}</p>}
        {(["name", "email", "source"] as const).map((field) => <div className="lead-field" key={field}>
          <label htmlFor={`lead-${field}`}>{field[0].toUpperCase() + field.slice(1)} (required)</label>
          <input id={`lead-${field}`} name={field} type={field === "email" ? "email" : "text"} value={form[field]}
            maxLength={field === "email" ? 320 : 200} required disabled={busy} aria-invalid={!!feedback?.fieldErrors[field]}
            aria-describedby={feedback?.fieldErrors[field] ? `lead-${field}-error` : undefined}
            onChange={(event) => setForm({ ...form, [field]: event.target.value })} />
          {feedback?.fieldErrors[field] && <p id={`lead-${field}-error`} role="alert">{feedback.fieldErrors[field].join("; ")}</p>}
        </div>)}
        <label htmlFor="lead-status">Status (required)</label>
        <select id="lead-status" name="status" value={form.status} disabled={busy}
          aria-invalid={!!feedback?.fieldErrors.status} aria-describedby={feedback?.fieldErrors.status ? "lead-status-error" : undefined}
          onChange={(event) => setForm({ ...form, status: event.target.value as LeadInput["status"] })}>
          {LEAD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
        {feedback?.fieldErrors.status && <p id="lead-status-error" role="alert">{feedback.fieldErrors.status.join("; ")}</p>}
        <label htmlFor="lead-notes">Notes (optional)</label>
        <textarea id="lead-notes" name="notes" value={form.notes ?? ""} maxLength={5000} disabled={busy}
          aria-invalid={!!feedback?.fieldErrors.notes} aria-describedby={feedback?.fieldErrors.notes ? "lead-notes-error" : undefined}
          onChange={(event) => setForm({ ...form, notes: event.target.value })} />
        {feedback?.fieldErrors.notes && <p id="lead-notes-error" role="alert">{feedback.fieldErrors.notes.join("; ")}</p>}
        <div className="lead-actions"><button type="submit" disabled={busy}>{busy ? "Saving…" : "Save lead"}</button>
          <button type="button" disabled={busy} onClick={() => { setFeedback(null); setMode(selected ? "view" : "list"); }}>Cancel</button></div>
      </form>
    </section>}
  </section>;
}
