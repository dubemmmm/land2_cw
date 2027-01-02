// The emails a lead sets off. Each is logged in lead_emails before it is sent,
// so one message never goes twice and a failed one is sent again by the daily run.
import crypto from "node:crypto";
import { getDb, nowIso } from "./database.js";
import { SOURCES, deadlineHours, getAgents, getLead, isOverdue } from "./leads.js";
import { sendMail } from "./mailer.js";

const DAY = 24 * 60 * 60 * 1000;
const TRIES = 3;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const list = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);

// Addresses come from settings, never from the code:
//   LEAD_ADMIN_TO    who hears about a lead nobody could be given, and about one
//                    left too long. When it is not set, ADMIN_EMAIL is used.
//   LEAD_ARCHIVE_TO  copied (BCC) on every email to an agent or a visitor.
// Both take one address or several, comma separated.
export const adminAddresses = () => {
  const named = [...new Set(list(process.env.LEAD_ADMIN_TO))];
  return named.length ? named : list(process.env.ADMIN_EMAIL).filter((address) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address));
};
const archive = () => list(process.env.LEAD_ARCHIVE_TO);

const lagosTime = (iso) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const fullName = (lead) => [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "A visitor";
const whatsapp = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits ? `https://wa.me/${digits.replace(/^0/, "234")}` : "";
};

function details(lead, base) {
  const tags = Object.entries(lead.tracking || {}).filter(([key]) => key !== "chat").map(([key, value]) => `${key}: ${value}`).join(", ");
  return [
    `Request: ${lead.subject}`,
    `Source: ${SOURCES[lead.source] || lead.source}`,
    lead.listingId ? `Plot: ${base}/listings/${lead.listingId}` : "",
    lead.areaName ? `Area: ${lead.areaName}` : "",
    "",
    `Name: ${fullName(lead)}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone || "not given"}`,
    "",
    "Message:",
    lead.message || "(none)",
    "",
    `Sent: ${lagosTime(lead.createdAt)} (Lagos time)`,
    `Contact by: ${lagosTime(lead.deadlineAt)} (Lagos time)`,
    tags ? `Campaign: ${tags}` : "",
    lead.tracking?.chat ? `Chat transcript: ${base}/leads/chats/${lead.tracking.chat}` : "",
    "",
    `Open the lead: ${base}/leads?lead=${lead.id}`
  ].filter((line, index, all) => line || all[index - 1]).join("\n");
}

const agentMail = (lead, agent, base) => ({
  to: agent.email,
  bcc: archive(),
  replyTo: lead.email,
  subject: `New lead assigned to you: ${lead.subject}`,
  text: `Hello ${agent.name.split(" ")[0]},\n\nA new lead has been assigned to you. Please contact them before the time below and log it on the lead.\n\n${details(lead, base)}\n\nSquaremeter by CW`
});

const adminMail = (lead, base) => ({
  bcc: archive(),
  replyTo: lead.email,
  subject: `Unassigned lead: ${lead.subject}`,
  text: `No agent could be given this lead, because none is marked available with an email address. Assign it from the leads desk.\n\n${details(lead, base)}\n\nSquaremeter by CW`
});

function visitorMail(lead, agent) {
  const first = lead.firstName || "there";
  const hours = deadlineHours();
  const asked = { plot: `your enquiry about "${lead.subject}"`, budget: "your request for plots in your budget" }[lead.source] || `your enquiry about ${lead.subject}`;
  const who = agent
    ? [
        `${agent.name}${agent.role ? `, ${agent.role}` : ""} will contact you within ${hours} business ${hours === 1 ? "hour" : "hours"} (Monday to Friday, 8am to 6pm Lagos time).`,
        "",
        "You can also reach them directly:",
        agent.phone ? `Phone: ${agent.phone}` : "",
        whatsapp(agent.phone) ? `WhatsApp: ${whatsapp(agent.phone)}` : "",
        agent.email ? `Email: ${agent.email}` : ""
      ].filter((line, index) => line || index === 1).join("\n")
    : `A CW adviser will contact you within ${hours} business ${hours === 1 ? "hour" : "hours"} (Monday to Friday, 8am to 6pm Lagos time).`;
  return {
    to: lead.email,
    bcc: [...(agent?.email ? [agent.email] : []), ...archive()],
    replyTo: agent?.email || "",
    subject: `We have your enquiry: ${lead.subject}`,
    text: `Hello ${first},\n\nThank you. We have received ${asked}.\n\n${who}\n\n${lead.message ? `Your message:\n${lead.message}\n\n` : ""}Squaremeter by CW`
  };
}

// Sends one logged email, trying up to three times. Returns its final status.
async function deliver(leadId, kind, mail) {
  const db = await getDb();
  const stamp = nowIso();
  await db.run(
    `INSERT INTO lead_emails (id, lead_id, kind, recipient, status, attempts, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)
     ON CONFLICT(lead_id, kind) DO NOTHING`,
    crypto.randomUUID(), leadId, kind, mail.to, stamp, stamp
  );
  const row = await db.get("SELECT id, status FROM lead_emails WHERE lead_id = ? AND kind = ?", leadId, kind);
  if (row.status === "sent" || row.status === "printed") return row.status;
  // Without a Resend key (local work) the message is printed once, not retried.
  const live = Boolean(process.env.RESEND_API_KEY);
  // Nobody is copied on a message already addressed to them.
  const sending = { ...mail, bcc: [...new Set(mail.bcc || [])].filter((address) => address && address !== mail.to) };
  let status = "failed";
  let attempts = 0;
  for (; attempts < (live ? TRIES : 1) && status === "failed"; ) {
    attempts += 1;
    if (await sendMail(sending)) status = "sent";
    else if (!live) status = "printed";
    else if (attempts < TRIES) await wait(600 * attempts);
  }
  await db.run("UPDATE lead_emails SET status = ?, attempts = attempts + ?, recipient = ?, updated_at = ? WHERE id = ?", status, attempts, mail.to, nowIso(), row.id);
  return status;
}

// Everything a saved lead owes: the agent's notice (or the admin's, when nobody
// could take it) and the visitor's confirmation. A duplicate only confirms.
export async function sendLeadEmails(leadId, base) {
  const lead = await getLead(leadId);
  if (!lead) return;
  const agent = lead.agentId ? (await getAgents()).find((item) => item.id === lead.agentId) : null;
  if (!lead.duplicateOf) {
    if (agent?.email) await deliver(lead.id, "agent", agentMail(lead, agent, base));
    else for (const to of adminAddresses()) await deliver(lead.id, `admin:${to}`, { ...adminMail(lead, base), to });
  }
  // A new account already gets its own confirmation email.
  if (lead.source !== "account") await deliver(lead.id, "visitor", visitorMail(lead, agent));
}

// Tells an agent a lead has been moved to them. Logged per agent, so moving it
// away and back does not write to them twice.
export async function reassignMail(lead, agent, base) {
  return deliver(lead.id, `reassign:${agent.id}`, { ...agentMail(lead, agent, base), subject: `Lead reassigned to you: ${lead.subject}` });
}

// The daily run: send what failed, and tell the admin about leads left more
// than a day past their deadline (once a day for each).
export async function runLeadChores(base) {
  const db = await getDb();
  const result = { resent: 0, escalated: 0 };
  const since = new Date(Date.now() - 3 * DAY).toISOString();
  const unsent = await db.all("SELECT DISTINCT lead_id AS leadId FROM lead_emails WHERE status = 'failed' AND attempts < 9 AND created_at >= ?", since);
  for (const { leadId } of unsent) {
    await sendLeadEmails(leadId, base);
    result.resent += 1;
  }

  const today = new Date().toISOString().slice(0, 10);
  const open = await db.all("SELECT id FROM leads WHERE first_contact_at = '' AND duplicate_of = '' AND status IN ('new', 'contacted', 'viewing') AND deadline_at != '' AND deadline_at < ?", new Date(Date.now() - DAY).toISOString());
  for (const { id } of open) {
    const lead = await getLead(id);
    if (!lead || !isOverdue(lead)) continue;
    for (const to of adminAddresses()) {
      // Once a day for each lead and each admin.
      if (await db.get("SELECT 1 AS found FROM lead_emails WHERE lead_id = ? AND kind = ? AND status != 'failed'", lead.id, `escalation:${today}:${to}`)) continue;
      const status = await deliver(lead.id, `escalation:${today}:${to}`, {
        to,
        bcc: archive(),
        subject: `Overdue lead, no contact logged: ${lead.subject}`,
        text: `This lead passed its contact deadline more than 24 hours ago and no contact has been logged.\n\nAssigned to: ${lead.agentName || "nobody"}\n\n${details(lead, base)}\n\nSquaremeter by CW`
      });
      if (status === "sent" || status === "printed") result.escalated += 1;
    }
  }
  return result;
}
