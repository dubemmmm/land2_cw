import crypto from "crypto";
import { NextResponse } from "next/server";
import { getAdminSession, withFaults } from "@/lib/auth";
import { getSyncStatus, syncFromAirtable } from "@/lib/airtableSync";

export const dynamic = "force-dynamic";
// Copying photos takes a while; a run stops itself well inside this.
export const maxDuration = 60;

// The daily run. Vercel's scheduler calls this with "Authorization: Bearer <CRON_SECRET>".
// A signed-in admin gets what the last run did instead.
export const GET = withFaults(async (request) => {
  if (fromScheduler(request)) return NextResponse.json(brief(await syncFromAirtable()));
  if (await getAdminSession()) return NextResponse.json((await getSyncStatus()) || {});
  return NextResponse.json({ error: "Admin login required" }, { status: 401 });
});

// "Sync now" on the listings page. One call does one run; the page calls again
// while photos are still waiting to be copied.
export async function POST() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  try {
    return NextResponse.json(await syncFromAirtable());
  } catch (error) {
    console.error("[sync] Airtable sync failed:", error);
    return NextResponse.json({ error: error.message || "The sync did not finish" }, { status: 502 });
  }
}

function fromScheduler(request) {
  const secret = String(process.env.CRON_SECRET || "");
  const given = String(request.headers.get("authorization") || "");
  const expected = `Bearer ${secret}`;
  return secret.length >= 16 && given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

// The scheduler's log needs the counts, not every row.
function brief(status) {
  const { skipped = [], attention = [], ...rest } = status;
  return { ...rest, skipped: skipped.length, attention: attention.length };
}
