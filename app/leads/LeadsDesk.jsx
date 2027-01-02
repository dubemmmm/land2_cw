"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Mail, MessageCircle, Phone, StickyNote } from "lucide-react";

const SOURCE_LABELS = { plot: "Plot enquiry", area: "Neighbourhood enquiry", estate: "Estate enquiry", budget: "Budget tool", account: "New account" };
const LOG = [
  { kind: "call", label: "Called", icon: Phone },
  { kind: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { kind: "email", label: "Emailed", icon: Mail },
  { kind: "note", label: "Note", icon: StickyNote }
];
const EVENT_WORDS = { call: "Called", whatsapp: "Messaged on WhatsApp", email: "Emailed", note: "Note", status: "Status", "follow-up": "Follow-up", reassign: "Reassigned" };
const FILTERS = [["open", "Open"], ["overdue", "Overdue"], ["unassigned", "Unassigned"], ["closed", "Closed"], ["all", "All"]];
const isOpen = (lead) => ["new", "contacted", "viewing"].includes(lead.status);

const when = (iso) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");
const fullName = (lead) => [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.email;
const waLink = (phone) => `https://wa.me/${String(phone).replace(/\D/g, "").replace(/^0/, "234")}`;

async function call(url, method, body) {
  try {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => ({}));
    return response.ok ? data : { error: data.error || "That did not save. Try again." };
  } catch {
    return { error: "Could not reach the server. Check your connection and try again." };
  }
}

// The leads desk: the list on the left, one lead and what was done about it on the right.
export default function LeadsDesk({ leads: initial, agents, admin, openId, statusLabels, hours }) {
  const [leads, setLeads] = useState(initial);
  const [filter, setFilter] = useState(openId ? "all" : "open");
  const [selectedId, setSelectedId] = useState(openId || "");
  const [events, setEvents] = useState([]);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => ({
    open: leads.filter((lead) => isOpen(lead) && !lead.duplicateOf).length,
    overdue: leads.filter((lead) => lead.overdue).length,
    unassigned: leads.filter((lead) => isOpen(lead) && !lead.agentId).length,
    closed: leads.filter((lead) => !isOpen(lead)).length,
    all: leads.length
  }), [leads]);
  const shown = useMemo(() => leads.filter((lead) => ({
    open: isOpen(lead) && !lead.duplicateOf,
    overdue: lead.overdue,
    unassigned: isOpen(lead) && !lead.agentId,
    closed: !isOpen(lead),
    all: true
  })[filter]), [leads, filter]);
  const selected = leads.find((lead) => lead.id === selectedId) || null;

  useEffect(() => {
    if (!selectedId) return undefined;
    let current = true;
    setEvents([]);
    setProblem("");
    setNote("");
    call(`/api/leads/${selectedId}`, "GET").then((data) => {
      if (current && data.events) setEvents(data.events);
    });
    return () => { current = false; };
  }, [selectedId]);

  async function save(method, body) {
    if (busy || !selected) return;
    setBusy(true);
    setProblem("");
    const data = await call(`/api/leads/${selected.id}`, method, body);
    setBusy(false);
    if (data.error) return setProblem(data.error);
    setLeads((all) => all.map((lead) => (lead.id === data.lead.id ? data.lead : lead)));
    setEvents(data.events);
    if (method === "POST") setNote("");
  }

  return (
    <div className="lead-desk">
      <header className="lead-head">
        <h1>Leads</h1>
        <p>{admin ? "Every request sent from the site" : "The requests assigned to you"}. First contact is due within {hours} business {hours === 1 ? "hour" : "hours"}, Monday to Friday, 8am to 6pm.</p>
      </header>

      <div className="lead-filters" role="group" aria-label="Show">
        {FILTERS.filter(([key]) => admin || key !== "unassigned").map(([key, label]) => (
          <button type="button" key={key} className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}<span>{counts[key]}</span>
          </button>
        ))}
      </div>

      <div className={`lead-cols ${selected ? "has-open" : ""}`}>
        <ul className="lead-list">
          {shown.map((lead) => (
            <li key={lead.id}>
              <button type="button" className={`lead-row ${lead.id === selectedId ? "active" : ""}`} aria-pressed={lead.id === selectedId} onClick={() => setSelectedId(lead.id)}>
                <span className="lead-row-top">
                  <strong>{fullName(lead)}</strong>
                  <time dateTime={lead.createdAt}>{when(lead.createdAt)}</time>
                </span>
                <span className="lead-row-subject">{lead.subject}</span>
                <span className="lead-row-meta">
                  <em className={`lead-pill is-${lead.status}`}>{statusLabels[lead.status]}</em>
                  {lead.overdue ? <em className="lead-pill is-overdue">Overdue</em> : null}
                  {lead.duplicateOf ? <em className="lead-pill">Duplicate</em> : null}
                  {admin ? <span>{lead.agentName || "Unassigned"}</span> : null}
                </span>
              </button>
            </li>
          ))}
          {shown.length === 0 ? <li className="lead-empty">{leads.length ? "No leads in this view." : "No leads yet. They appear here as soon as someone sends a form on the site."}</li> : null}
        </ul>

        {selected ? (
          <section className="lead-card" aria-label={`Lead from ${fullName(selected)}`}>
            <button type="button" className="lead-back" onClick={() => setSelectedId("")}>Back to the list</button>
            <header>
              <h2>{fullName(selected)}</h2>
              <p>
                {selected.listingId ? <Link href={`/listings/${selected.listingId}`}>{selected.subject}</Link> : selected.subject}
                <span>{SOURCE_LABELS[selected.source] || selected.source}</span>
              </p>
            </header>

            <div className="lead-reach">
              {selected.phone ? <a href={`tel:${selected.phone}`}><Phone size={15} aria-hidden="true" />{selected.phone}</a> : null}
              {selected.phone ? <a href={waLink(selected.phone)} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true" />WhatsApp</a> : null}
              <a href={`mailto:${selected.email}`}><Mail size={15} aria-hidden="true" />{selected.email}</a>
            </div>

            {selected.message ? <blockquote>{selected.message}</blockquote> : null}

            <dl className="lead-facts">
              <div><dt>Sent</dt><dd>{when(selected.createdAt)}</dd></div>
              <div>
                <dt>{selected.firstContactAt ? "First contact" : "Contact by"}</dt>
                <dd className={selected.overdue ? "is-late" : ""}>{when(selected.firstContactAt || selected.deadlineAt)}{selected.overdue ? ", overdue" : ""}</dd>
              </div>
              {selected.areaName ? <div><dt>Area</dt><dd>{selected.areaName}</dd></div> : null}
              <div><dt>Assigned to</dt><dd>{selected.agentName || "Nobody yet"}</dd></div>
              {selected.tracking?.chat ? <div><dt>Chat</dt><dd><a href={`/leads/chats/${selected.tracking.chat}`}>Read the transcript</a></dd></div> : null}
              {Object.keys(selected.tracking || {}).filter((key) => key !== "chat").length ? <div><dt>Campaign</dt><dd>{Object.entries(selected.tracking).filter(([key]) => key !== "chat").map(([key, value]) => `${key.replace("utm_", "")}: ${value}`).join(", ")}</dd></div> : null}
            </dl>
            {selected.assignReason ? <p className="lead-why">{selected.assignReason}</p> : null}

            <div className="lead-controls">
              <label>
                Status
                <select value={selected.status} disabled={busy} onChange={(event) => save("PATCH", { status: event.target.value })}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>
                Follow up on
                <input type="date" value={selected.followUpAt || ""} disabled={busy} onChange={(event) => save("PATCH", { followUpAt: event.target.value })} />
              </label>
              {admin ? (
                <label>
                  Agent
                  <select value={selected.agentId} disabled={busy} onChange={(event) => event.target.value && save("PATCH", { agentId: event.target.value })}>
                    {selected.agentId ? null : <option value="">Choose an agent</option>}
                    {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}{agent.canTake ? "" : " (no email or unavailable)"}</option>)}
                  </select>
                </label>
              ) : null}
            </div>

            <div className="lead-log">
              <h3>Log what you did</h3>
              <textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was said, or what happens next (optional, except for a note)" aria-label="Note" />
              <div>
                {LOG.map(({ kind, label, icon: Icon }) => (
                  <button type="button" key={kind} disabled={busy} onClick={() => save("POST", { kind, note })}><Icon size={15} aria-hidden="true" />{label}</button>
                ))}
              </div>
              {problem ? <p className="lead-problem" role="alert">{problem}</p> : null}
            </div>

            <ol className="lead-events">
              {events.map((event) => (
                <li key={event.id}>
                  <b>{EVENT_WORDS[event.kind] || event.kind}</b>
                  {event.note ? <span>{event.note}</span> : null}
                  <small>{[event.actor, when(event.createdAt)].filter(Boolean).join(", ")}</small>
                </li>
              ))}
              {events.length === 0 ? <li className="lead-empty">Nothing logged yet.</li> : null}
            </ol>

            {admin && selected.assignScores?.length ? (
              <details className="lead-scores">
                <summary>How the agent was chosen</summary>
                <table>
                  <thead><tr><th scope="col">Agent</th><th scope="col">Score</th><th scope="col">Open</th><th scope="col">Overdue</th><th scope="col">Response</th><th scope="col">Area</th><th scope="col">Specialty</th></tr></thead>
                  <tbody>
                    {selected.assignScores.map((row) => (
                      <tr key={row.id}><th scope="row">{row.name}</th><td>{row.score}</td><td>{row.open}</td><td>{row.overdue}</td><td>{Math.round(row.response * 100)}%</td><td>{row.area ? "Yes" : "No"}</td><td>{row.specialty ? "Yes" : "No"}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p>The lowest score wins. A plot&rsquo;s named contact is chosen before the scores are used.</p>
              </details>
            ) : null}
          </section>
        ) : (
          <p className="lead-pick">Choose a lead to see its details and log what you did.</p>
        )}
      </div>
    </div>
  );
}
