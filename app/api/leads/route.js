import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { clientIp, crossSiteResponse, withFaults } from "@/lib/auth";
import { sendLeadEmails } from "@/lib/leadMail";
import { createLead } from "@/lib/leads";
import { getLandListing } from "@/lib/listingStore";
import { siteUrl } from "@/lib/mailer";
import { getNeighborhood } from "@/lib/neighborhoodStore";
import { allowAttempt, isEmail, normalizeEmail } from "@/lib/userStore";

export const dynamic = "force-dynamic";
const MINUTE = 60 * 1000;
const VISIT_COOKIE = "sq_visit";
const PUBLIC_SOURCES = ["plot", "area", "estate", "budget"];
const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Every form on the site posts here. One lead is made, an agent is chosen, and
// both sides are emailed once the answer has gone back to the visitor.
export const POST = withFaults(async (request) => {
  const refused = crossSiteResponse(request);
  if (refused) return refused;
  const body = await request.json().catch(() => ({}));
  // A field people never see. Only a script fills it in, and it is told all went well.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const source = PUBLIC_SOURCES.includes(body.source) ? body.source : "plot";
  const firstName = clean(body.firstName, 80);
  const lastName = clean(body.lastName, 80);
  const email = normalizeEmail(body.email);
  const phone = clean(body.phone, 40);
  const errors = {};
  if (!firstName) errors.firstName = "Enter your first name.";
  if (!lastName) errors.lastName = "Enter your last name.";
  if (!isEmail(email)) errors.email = "Enter a valid email address.";
  if (phone.replace(/\D/g, "").length < 7) errors.phone = "Enter a phone number we can reach you on.";
  if (body.consent !== true) errors.consent = "Tick the box so we can contact you.";
  if (Object.keys(errors).length) return NextResponse.json({ error: "Check the marked fields and send again.", errors }, { status: 400 });

  // Three in ten minutes for one browser, across all the forms. A browser is
  // known by a cookie set on its first request. A script that drops the cookie
  // is held by the second limit, on its connection.
  const ip = clientIp(request);
  const known = clean(request.cookies.get(VISIT_COOKIE)?.value, 64);
  const visit = known || crypto.randomUUID();
  const max = Number(process.env.LEAD_RATE_MAX) > 0 ? Number(process.env.LEAD_RATE_MAX) : 3;
  const allowed = (await allowAttempt(`lead:${visit}`, max, 10 * MINUTE)) && (await allowAttempt(`lead-ip:${ip}`, max * 10, 60 * MINUTE));
  if (!allowed) return NextResponse.json({ error: "You have sent several requests in a short time. Try again in ten minutes, or message us on WhatsApp." }, { status: 429 });

  const listing = source === "plot" && body.listingId ? await getLandListing(clean(body.listingId, 160)) : null;
  if (source === "plot" && !listing) return NextResponse.json({ error: "That plot is no longer listed. Send your enquiry from another plot." }, { status: 400 });
  const area = listing ? null : body.areaId ? await getNeighborhood(clean(body.areaId, 80)) : null;
  const areaName = listing?.neighborhoodName || area?.name || "";
  const subject =
    listing?.title ||
    (source === "estate" && clean(body.subject, 120) ? `${clean(body.subject, 120)}${areaName ? `, ${areaName}` : ""}` : "") ||
    (source === "budget" ? "Plots in my budget" : "") ||
    (areaName ? `Land in ${areaName}` : "Land in Lagos");

  const tracking = {};
  for (const [key, value] of Object.entries(body.tracking && typeof body.tracking === "object" ? body.tracking : {}).slice(0, 8)) {
    if (/^utm_[a-z]{2,12}$/.test(key) && clean(value, 120)) tracking[key] = clean(value, 120);
  }

  const { lead } = await createLead({
    source,
    subject,
    listing,
    areaId: listing?.neighborhoodId || area?.id || "",
    areaName,
    landUse: listing?.landUse || "",
    firstName,
    lastName,
    email,
    phone,
    message: String(body.message ?? "").trim().slice(0, 2000),
    tracking,
    ip
  });

  // The lead is saved; the emails follow without keeping the visitor waiting,
  // and a fault in sending them never loses the lead.
  const base = siteUrl(request);
  after(() => sendLeadEmails(lead.id, base).catch((error) => console.error("[leads] emails not sent:", error)));

  const response = NextResponse.json({ ok: true, agent: lead.agentName ? lead.agentName.split(" ")[0] : "" });
  if (!known) response.cookies.set(VISIT_COOKIE, visit, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
});
