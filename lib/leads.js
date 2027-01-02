// Every form on the site makes a lead here, through one path:
//   check it (bot trap and rate limit are the route's job; duplicates are here),
//   set the deadline for first contact, choose an agent, save it.
// The emails it sets off are in lib/leadMail.js.
import crypto from "node:crypto";
import { getDb, nowIso } from "./database.js";

// What each capture point is called on the lead.
export const SOURCES = {
  plot: "Plot enquiry",
  area: "Neighbourhood enquiry",
  estate: "Estate enquiry",
  budget: "Budget tool: plots in my budget",
  account: "New account",
  chat: "Chat assistant: speak to an adviser"
};

export const STATUSES = ["new", "contacted", "viewing", "won", "lost"];
export const OPEN_STATUSES = ["new", "contacted", "viewing"];
export const STATUS_LABELS = { new: "New", contacted: "Contacted", viewing: "Viewing arranged", won: "Won", lost: "Closed, no sale" };
// Contact that counts as reaching the visitor, and so stops the clock.
export const CONTACT_KINDS = ["call", "whatsapp", "email"];

const HOUR = 60 * 60 * 1000;
// Lagos keeps one clock all year, an hour ahead of UTC.
const LAGOS = HOUR;
const OPENS = 8;
const CLOSES = 18;
const number = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
export const deadlineHours = () => number(process.env.LEAD_DEADLINE_HOURS, 2);
const dedupHours = () => number(process.env.LEAD_DEDUP_HOURS, 6);

// When a lead that arrives at `from` must have been contacted: so many working
// hours later, counting only Monday to Friday, 08:00 to 18:00 in Lagos. A lead
// that arrives out of hours starts its clock at the next opening.
export function contactDeadline(from = new Date(), hours = deadlineHours()) {
  // Lagos wall-clock time, held in a Date's UTC fields.
  let at = from.getTime() + LAGOS;
  let left = hours * HOUR;
  for (let guard = 0; guard < 400; guard += 1) {
    const day = new Date(at);
    const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
    const opens = midnight + OPENS * HOUR;
    const closes = midnight + CLOSES * HOUR;
    const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
    if (weekend || at >= closes) {
      at = midnight + 24 * HOUR + OPENS * HOUR;
      continue;
    }
    if (at < opens) at = opens;
    if (left <= closes - at) return new Date(at + left - LAGOS);
    left -= closes - at;
    at = midnight + 24 * HOUR + OPENS * HOUR;
  }
  return new Date(from.getTime() + hours * HOUR);
}

export function isOverdue(lead, now = Date.now()) {
  return OPEN_STATUSES.includes(lead.status) && !lead.firstContactAt && !lead.duplicateOf && Boolean(lead.deadlineAt) && Date.parse(lead.deadlineAt) < now;
}

// The visitor's address is kept only as a hash, enough to see repeats.
export function hashIp(ip) {
  return crypto.createHash("sha256").update(`${process.env.AUTH_SECRET || "squaremeter"}:${ip}`).digest("hex").slice(0, 32);
}

/* ---------- Choosing the agent ---------- */

const WEIGHTS = { open: 0.35, overdue: 0.25, response: 0.2, area: 0.12, specialty: 0.08 };
const digits = (value) => String(value || "").replace(/\D/g, "").slice(-10);
const words = (value) => String(value || "").toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((word) => word.length > 1);
const slug = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let last = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = row[j];
      row[j] = next;
    }
  }
  return row[b.length];
}

// "Ada Obi" is "Ada N. Obi" and "Ada Oby", but a first name alone is nobody.
function sameName(a, b) {
  const one = words(a);
  const two = words(b);
  if (one.length < 2 || two.length < 2) return one.join(" ") === two.join(" ") && one.length > 0;
  const [short, long] = one.length <= two.length ? [one, two] : [two, one];
  if (short.every((word) => long.includes(word))) return true;
  const left = one.join("");
  const right = two.join("");
  return left.length >= 6 && distance(left, right) <= 2;
}

// The agent a plot names as its contact. Phone first, then name; never a guess
// when two agents fit.
export function contactAgent(listing, agents) {
  if (!listing) return null;
  const phone = digits(listing.agentPhone);
  const byPhone = phone.length >= 7 ? agents.filter((agent) => digits(agent.phone) === phone) : [];
  if (byPhone.length === 1) return byPhone[0];
  const byName = listing.agentName ? agents.filter((agent) => sameName(agent.name, listing.agentName)) : [];
  return byName.length === 1 ? byName[0] : null;
}

const covers = (agent, lead) => {
  const areas = String(agent.areas || "").split(",").map(slug).filter(Boolean);
  return areas.length > 0 && [slug(lead.areaId), slug(lead.areaName)].filter(Boolean).some((area) => areas.includes(area));
};
const specialises = (agent, lead) => {
  const want = slug(lead.landUse);
  return Boolean(want) && String(agent.specialty || "").split(",").map(slug).some((item) => item && (item === want || want.includes(item) || item.includes(want)));
};

// Lowest score wins. Load counts against an agent; a good record and a fit
// with the lead count in their favour. Ties go to whoever was assigned longest ago.
export function scoreAgents(agents, loads, lead) {
  const most = (key) => Math.max(1, ...agents.map((agent) => loads.get(agent.id)?.[key] || 0));
  const mostOpen = most("open");
  const mostOverdue = most("overdue");
  return agents
    .map((agent) => {
      const load = loads.get(agent.id) || { open: 0, overdue: 0 };
      const area = covers(agent, lead);
      const specialty = specialises(agent, lead);
      const score =
        WEIGHTS.open * (load.open / mostOpen) +
        WEIGHTS.overdue * (load.overdue / mostOverdue) -
        WEIGHTS.response * Number(agent.responseScore ?? 1) -
        WEIGHTS.area * (area ? 1 : 0) -
        WEIGHTS.specialty * (specialty ? 1 : 0);
      return { id: agent.id, name: agent.name, score: Math.round(score * 1000) / 1000, open: load.open, overdue: load.overdue, response: Number(agent.responseScore ?? 1), area, specialty, lastAssignedAt: agent.lastAssignedAt || "" };
    })
    .sort((a, b) => a.score - b.score || a.lastAssignedAt.localeCompare(b.lastAssignedAt) || a.name.localeCompare(b.name));
}

export async function getAgents() {
  return (await getDb()).all(
    `SELECT id, name, role, phone, email, areas, specialty, available, response_score AS responseScore, last_assigned_at AS lastAssignedAt
     FROM agents ORDER BY name`
  );
}

// An agent can be given leads when they are marked available and have an email to be told at.
const canTake = (agent) => Number(agent.available) === 1 && Boolean(agent.email);

async function agentLoads(db) {
  const rows = await db.all(
    `SELECT agent_id AS agentId, status, deadline_at AS deadlineAt, first_contact_at AS firstContactAt, duplicate_of AS duplicateOf
     FROM leads WHERE agent_id != '' AND duplicate_of = '' AND status IN (${OPEN_STATUSES.map(() => "?").join(", ")})`,
    ...OPEN_STATUSES
  );
  const loads = new Map();
  const now = Date.now();
  for (const row of rows) {
    const load = loads.get(row.agentId) || { open: 0, overdue: 0 };
    load.open += 1;
    if (isOverdue(row, now)) load.overdue += 1;
    loads.set(row.agentId, load);
  }
  return loads;
}

// { agent, reason, scores }. agent is null when nobody can take the lead.
export async function chooseAgent(lead, listing = null) {
  const db = await getDb();
  const agents = (await getAgents()).filter(canTake);
  if (!agents.length) return { agent: null, reason: "No agent is available, so the admin was told instead.", scores: [] };
  const scores = scoreAgents(agents, await agentLoads(db), lead);
  const contact = contactAgent(listing, agents);
  if (contact) return { agent: contact, reason: "Named as the contact on this plot.", scores };
  const best = scores[0];
  const why = [
    `${best.open} open ${best.open === 1 ? "lead" : "leads"}`,
    best.overdue ? `${best.overdue} overdue` : "",
    best.area ? `covers ${lead.areaName || lead.areaId}` : "",
    best.specialty ? `handles ${lead.landUse}` : ""
  ].filter(Boolean).join(", ");
  return { agent: agents.find((agent) => agent.id === best.id), reason: `Best score of ${scores.length} available ${scores.length === 1 ? "agent" : "agents"} (${why}).`, scores };
}

/* ---------- Saving ---------- */

const COLUMNS = `id, source, request_key AS requestKey, subject, listing_id AS listingId, area_id AS areaId, area_name AS areaName,
  first_name AS firstName, last_name AS lastName, email, phone, message, tracking, status, agent_id AS agentId, agent_name AS agentName,
  assign_reason AS assignReason, assign_scores AS assignScores, deadline_at AS deadlineAt, first_contact_at AS firstContactAt,
  follow_up_at AS followUpAt, duplicate_of AS duplicateOf, created_at AS createdAt, updated_at AS updatedAt`;

const parse = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};
const shape = (row) => (row ? { ...row, tracking: parse(row.tracking, {}), assignScores: parse(row.assignScores, []), overdue: isOverdue(row) } : null);

// Makes the lead. Returns { lead, duplicate }: a duplicate is the same email
// asking for the same thing again inside the window; it is kept, under the
// first lead and its agent, and the agent is not told twice.
export async function createLead({ source, subject, listing = null, areaId = "", areaName = "", landUse = "", firstName = "", lastName = "", email, phone = "", message = "", tracking = {}, ip = "" }) {
  const db = await getDb();
  const now = new Date();
  const requestKey = `${source}:${listing?.id || slug(subject)}`;
  const since = new Date(now.getTime() - dedupHours() * HOUR).toISOString();
  const first = await db.get(
    `SELECT id, agent_id AS agentId, agent_name AS agentName FROM leads
     WHERE email = ? AND request_key = ? AND duplicate_of = '' AND created_at >= ? ORDER BY created_at LIMIT 1`,
    email, requestKey, since
  );

  const picked = first ? null : await chooseAgent({ areaId, areaName, landUse }, listing);
  const agent = first ? { id: first.agentId, name: first.agentName } : picked.agent;
  const id = crypto.randomUUID();
  const stamp = now.toISOString();
  await db.run(
    `INSERT INTO leads (id, source, request_key, subject, listing_id, area_id, area_name, first_name, last_name, email, phone, message,
       tracking, ip_hash, status, agent_id, agent_name, assign_reason, assign_scores, deadline_at, duplicate_of, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, source, requestKey, subject, listing?.id || "", areaId, areaName, firstName, lastName, email, phone, message,
    JSON.stringify(tracking), ip ? hashIp(ip) : "", agent?.id || "", agent?.name || "",
    first ? "Duplicate of an earlier request; kept with the same agent." : picked.reason,
    JSON.stringify(first ? [] : picked.scores), contactDeadline(now).toISOString(), first?.id || "", stamp, stamp
  );
  if (!first && agent) await db.run("UPDATE agents SET last_assigned_at = ? WHERE id = ?", stamp, agent.id);
  return { lead: await getLead(id), duplicate: Boolean(first) };
}

export async function getLead(id) {
  return shape(await (await getDb()).get(`SELECT ${COLUMNS} FROM leads WHERE id = ?`, id));
}

// Newest first. `agentId` limits the list to one agent's own leads.
export async function getLeads({ agentId = "", limit = 500 } = {}) {
  const db = await getDb();
  const rows = agentId
    ? await db.all(`SELECT ${COLUMNS} FROM leads WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?`, agentId, limit)
    : await db.all(`SELECT ${COLUMNS} FROM leads ORDER BY created_at DESC LIMIT ?`, limit);
  return rows.map(shape);
}

export async function getLeadEvents(leadId) {
  return (await getDb()).all("SELECT id, kind, note, actor, created_at AS createdAt FROM lead_events WHERE lead_id = ? ORDER BY created_at DESC", leadId);
}

export async function addLeadEvent(leadId, { kind, note = "", actor = "" }) {
  const db = await getDb();
  const stamp = nowIso();
  await db.run("INSERT INTO lead_events (id, lead_id, kind, note, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)", crypto.randomUUID(), leadId, kind, note, actor, stamp);
  // Reaching the visitor stops the clock, and a new lead becomes a contacted one.
  if (CONTACT_KINDS.includes(kind)) {
    await db.run("UPDATE leads SET first_contact_at = ?, updated_at = ? WHERE id = ? AND first_contact_at = ''", stamp, stamp, leadId);
    await db.run("UPDATE leads SET status = 'contacted', updated_at = ? WHERE id = ? AND status = 'new'", stamp, leadId);
  }
}

export async function updateLead(id, { status, followUpAt, agent }, actor = "") {
  const db = await getDb();
  const lead = await getLead(id);
  if (!lead) return null;
  const stamp = nowIso();
  if (status && STATUSES.includes(status) && status !== lead.status) {
    await db.run("UPDATE leads SET status = ?, updated_at = ? WHERE id = ?", status, stamp, id);
    await addLeadEvent(id, { kind: "status", note: `${STATUS_LABELS[lead.status]} to ${STATUS_LABELS[status]}`, actor });
  }
  if (followUpAt !== undefined && followUpAt !== lead.followUpAt) {
    await db.run("UPDATE leads SET follow_up_at = ?, updated_at = ? WHERE id = ?", followUpAt, stamp, id);
    await addLeadEvent(id, { kind: "follow-up", note: followUpAt ? `Follow up on ${followUpAt}` : "Follow-up cleared", actor });
  }
  if (agent && agent.id !== lead.agentId) {
    await db.run("UPDATE leads SET agent_id = ?, agent_name = ?, assign_reason = ?, updated_at = ? WHERE id = ?", agent.id, agent.name, `Reassigned by ${actor || "the admin"}.`, stamp, id);
    await db.run("UPDATE agents SET last_assigned_at = ? WHERE id = ?", stamp, agent.id);
    await addLeadEvent(id, { kind: "reassign", note: `${lead.agentName || "Unassigned"} to ${agent.name}`, actor });
  }
  return getLead(id);
}

// Each agent's response score: the share of their last 30 days of leads that
// were contacted before the deadline. An agent with no leads keeps a full score.
export async function refreshResponseScores() {
  const db = await getDb();
  const since = new Date(Date.now() - 30 * 24 * HOUR).toISOString();
  const rows = await db.all(
    `SELECT agent_id AS agentId, deadline_at AS deadlineAt, first_contact_at AS firstContactAt FROM leads
     WHERE agent_id != '' AND duplicate_of = '' AND created_at >= ?`,
    since
  );
  const tally = new Map();
  const now = Date.now();
  for (const row of rows) {
    const due = Date.parse(row.deadlineAt);
    // A lead still inside its deadline says nothing yet.
    if (!row.firstContactAt && due > now) continue;
    const entry = tally.get(row.agentId) || { met: 0, all: 0 };
    entry.all += 1;
    if (row.firstContactAt && Date.parse(row.firstContactAt) <= due) entry.met += 1;
    tally.set(row.agentId, entry);
  }
  for (const agent of await getAgents()) {
    const entry = tally.get(agent.id);
    await db.run("UPDATE agents SET response_score = ? WHERE id = ?", entry ? Math.round((entry.met / entry.all) * 100) / 100 : 1, agent.id);
  }
  return tally.size;
}
