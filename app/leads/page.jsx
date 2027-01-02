import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { leadViewer } from "@/lib/leadAccess";
import { STATUS_LABELS, deadlineHours, getAgents, getLeads } from "@/lib/leads";
import LeadsDesk from "./LeadsDesk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leads — Squaremeter by CW" };

// The leads desk. The admin sees every lead; an agent sees their own.
export default async function LeadsPage({ searchParams }) {
  const viewer = await leadViewer();
  const { lead: openId = "" } = await searchParams;
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/leads${openId ? `?lead=${openId}` : ""}`)}`);
  const [leads, agents] = await Promise.all([getLeads(viewer.admin ? {} : { agentId: viewer.agent.id }), getAgents()]);
  return (
    <AppShell active="leads">
      <LeadsDesk
        leads={leads}
        agents={agents.map(({ id, name, email, available, responseScore }) => ({ id, name, canTake: Boolean(email) && Number(available) === 1, responseScore }))}
        admin={viewer.admin}
        viewerName={viewer.name}
        openId={String(openId)}
        statusLabels={STATUS_LABELS}
        hours={deadlineHours()}
      />
    </AppShell>
  );
}
