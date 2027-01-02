// Who may open the leads desk: the CW admin sees every lead; a signed-in
// person whose account email is an agent's email sees that agent's own.
import { getAdminSession, getUserSession } from "./auth.js";
import { getAgents } from "./leads.js";

// { admin: true, name } | { admin: false, agent, name } | null
export async function leadViewer() {
  const admin = await getAdminSession();
  if (admin) return { admin: true, agent: null, name: "CW admin" };
  const user = await getUserSession();
  if (!user?.email) return null;
  const agent = (await getAgents()).find((item) => item.email && item.email === String(user.email).toLowerCase());
  return agent ? { admin: false, agent, name: agent.name } : null;
}

export const canSee = (viewer, lead) => Boolean(viewer && lead && (viewer.admin || viewer.agent.id === lead.agentId));
