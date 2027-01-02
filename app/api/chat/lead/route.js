import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { getConversation, lastQuestions, linkLead } from "@/lib/assistant/store";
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
const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// "Speak to an adviser" in the chat. It makes a lead through the same pipeline
// as every form: bot trap, rate limit, agent assignment and both emails. The
// lead carries the visitor's last ten questions and points at the transcript.
export const POST = withFaults(async (request) => {
  const refused = crossSiteResponse(request);
  if (refused) return refused;
  const body = await request.json().catch(() => ({}));
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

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

  const ip = clientIp(request);
  const known = clean(request.cookies.get(VISIT_COOKIE)?.value, 64);
  const visit = known || crypto.randomUUID();
  const max = Number(process.env.LEAD_RATE_MAX) > 0 ? Number(process.env.LEAD_RATE_MAX) : 3;
  const allowed = (await allowAttempt(`lead:${visit}`, max, 10 * MINUTE)) && (await allowAttempt(`lead-ip:${ip}`, max * 10, 60 * MINUTE));
  if (!allowed) return NextResponse.json({ error: "You have sent several requests in a short time. Try again in ten minutes, or message us on WhatsApp." }, { status: 429 });

  // Only this browser's own conversation is attached.
  const found = body.chatId ? await getConversation(clean(body.chatId, 64)) : null;
  const conversation = found && found.visit === visit ? found : null;
  const questions = conversation ? await lastQuestions(conversation.id, 10) : [];

  const listing = body.listingId ? await getLandListing(clean(body.listingId, 160)) : null;
  const area = listing ? null : body.areaId ? await getNeighborhood(clean(body.areaId, 80)) : null;
  const areaName = listing?.neighborhoodName || area?.name || "";
  const note = String(body.message ?? "").trim().slice(0, 600);
  const message = [note, questions.length ? `Asked the assistant:\n${questions.map((question) => `- ${clean(question, 300)}`).join("\n")}` : ""].filter(Boolean).join("\n\n").slice(0, 4000);

  const { lead } = await createLead({
    source: "chat",
    subject: listing?.title || (areaName ? `Land in ${areaName}` : "Land in Lagos"),
    listing,
    areaId: listing?.neighborhoodId || area?.id || "",
    areaName,
    landUse: listing?.landUse || "",
    firstName,
    lastName,
    email,
    phone,
    message,
    tracking: conversation ? { chat: conversation.id } : {},
    ip
  });
  if (conversation) await linkLead(conversation.id, lead.id);

  const base = siteUrl(request);
  after(() => sendLeadEmails(lead.id, base).catch((error) => console.error("[leads] emails not sent:", error)));

  const response = NextResponse.json({ ok: true, agent: lead.agentName ? lead.agentName.split(" ")[0] : "" });
  if (!known) response.cookies.set(VISIT_COOKIE, visit, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
});
