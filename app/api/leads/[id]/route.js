import { NextResponse } from "next/server";
import { crossSiteResponse, withFaults } from "@/lib/auth";
import { canSee, leadViewer } from "@/lib/leadAccess";
import { reassignMail } from "@/lib/leadMail";
import { CONTACT_KINDS, STATUSES, addLeadEvent, getAgents, getLead, getLeadEvents, updateLead } from "@/lib/leads";
import { siteUrl } from "@/lib/mailer";

export const dynamic = "force-dynamic";
const LOG_KINDS = [...CONTACT_KINDS, "note"];

async function open(request, params) {
  const refused = crossSiteResponse(request);
  if (refused) return { refused };
  const viewer = await leadViewer();
  if (!viewer) return { refused: NextResponse.json({ error: "Sign in to continue" }, { status: 401 }) };
  const lead = await getLead((await params).id);
  if (!canSee(viewer, lead)) return { refused: NextResponse.json({ error: "That lead is not yours to open." }, { status: 404 }) };
  return { viewer, lead };
}

// One lead with what has been done about it.
export const GET = withFaults(async (request, { params }) => {
  const { refused, lead } = await open(request, params);
  if (refused) return refused;
  return NextResponse.json({ lead, events: await getLeadEvents(lead.id) });
});

// Change its status or follow-up date, or (admin only) give it to another agent.
export const PATCH = withFaults(async (request, { params }) => {
  const { refused, viewer, lead } = await open(request, params);
  if (refused) return refused;
  const body = await request.json().catch(() => ({}));
  const change = {};
  if (STATUSES.includes(body.status)) change.status = body.status;
  if (typeof body.followUpAt === "string" && (body.followUpAt === "" || /^\d{4}-\d{2}-\d{2}$/.test(body.followUpAt))) change.followUpAt = body.followUpAt;
  let reassigned = false;
  if (body.agentId !== undefined && body.agentId !== lead.agentId) {
    if (!viewer.admin) return NextResponse.json({ error: "Only the admin can reassign a lead." }, { status: 403 });
    const agent = (await getAgents()).find((item) => item.id === body.agentId);
    if (!agent) return NextResponse.json({ error: "Choose an agent from the list." }, { status: 400 });
    change.agent = agent;
    reassigned = true;
  }
  const updated = await updateLead(lead.id, change, viewer.name);
  // The new agent is told, once for each agent the lead is given to.
  if (reassigned && change.agent.email) {
    await reassignMail(updated, change.agent, siteUrl(request));
  }
  return NextResponse.json({ lead: updated, events: await getLeadEvents(lead.id) });
});

// Log a call, a WhatsApp message, an email or a note.
export const POST = withFaults(async (request, { params }) => {
  const { refused, viewer, lead } = await open(request, params);
  if (refused) return refused;
  const body = await request.json().catch(() => ({}));
  if (!LOG_KINDS.includes(body.kind)) return NextResponse.json({ error: "Choose what you did." }, { status: 400 });
  const note = String(body.note ?? "").trim().slice(0, 1000);
  if (body.kind === "note" && !note) return NextResponse.json({ error: "Write the note first." }, { status: 400 });
  await addLeadEvent(lead.id, { kind: body.kind, note, actor: viewer.name });
  return NextResponse.json({ lead: await getLead(lead.id), events: await getLeadEvents(lead.id) });
});
