import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminSession, withFaults } from "@/lib/auth";
import { runLeadChores } from "@/lib/leadMail";
import { refreshResponseScores } from "@/lib/leads";
import { siteUrl } from "@/lib/mailer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Once a day, from Vercel's scheduler ("Authorization: Bearer <CRON_SECRET>") or
// a signed-in admin: send lead emails that failed, tell the admin about leads
// more than a day overdue, and work out each agent's response score again.
export const GET = withFaults(async (request) => {
  if (!fromScheduler(request) && !(await getAdminSession())) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const chores = await runLeadChores(siteUrl(request));
  return NextResponse.json({ ...chores, scored: await refreshResponseScores() });
});

function fromScheduler(request) {
  const secret = String(process.env.CRON_SECRET || "");
  const given = String(request.headers.get("authorization") || "");
  const expected = `Bearer ${secret}`;
  return secret.length >= 16 && given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
