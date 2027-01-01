import { NextResponse } from "next/server";
import { clientIp, crossSiteResponse } from "@/lib/auth";
import { addEnquiry } from "@/lib/enquiryStore";
import { getLandListing } from "@/lib/listingStore";
import { sendMail, siteUrl } from "@/lib/mailer";
import { allowAttempt, isEmail, normalizeEmail } from "@/lib/userStore";

export const dynamic = "force-dynamic";
const HOUR = 60 * 60 * 1000;
const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// An enquiry about one plot. It is saved for the desk and emailed to the team.
// ENQUIRY_TO: where the email goes; hello@cwlagos.com when it is not set.
export async function POST(request) {
  const refused = crossSiteResponse(request);
  if (refused) return refused;
  const body = await request.json().catch(() => ({}));
  // A field people never see. Only a script fills it in, and it is told all went well.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const firstName = clean(body.firstName, 80);
  const lastName = clean(body.lastName, 80);
  const email = normalizeEmail(body.email);
  const phone = clean(body.phone, 40);
  const message = String(body.message ?? "").trim().slice(0, 2000);
  const errors = {};
  if (!firstName) errors.firstName = "Enter your first name.";
  if (!lastName) errors.lastName = "Enter your last name.";
  if (!isEmail(email)) errors.email = "Enter a valid email address.";
  if (phone.replace(/\D/g, "").length < 7) errors.phone = "Enter a phone number we can reach you on.";
  if (body.consent !== true) errors.consent = "Tick the box so we can contact you.";
  if (Object.keys(errors).length) return NextResponse.json({ error: "Check the marked fields and send again.", errors }, { status: 400 });

  if (!(await allowAttempt(`enquiry-ip:${clientIp(request)}`, 10, HOUR))) {
    return NextResponse.json({ error: "Too many enquiries from this connection. Try again in an hour, or message us on WhatsApp." }, { status: 429 });
  }

  const listing = body.listingId ? await getLandListing(clean(body.listingId, 120)) : null;
  const listingTitle = listing?.title || "";
  await addEnquiry({ listingId: listing?.id || "", listingTitle, firstName, lastName, email, phone, message });

  await sendMail({
    to: process.env.ENQUIRY_TO || "hello@cwlagos.com",
    subject: `Plot enquiry: ${listingTitle || "general"}`,
    text: [
      `${firstName} ${lastName} asked about ${listingTitle ? `"${listingTitle}"` : "land on Squaremeter"}.`,
      listing ? `${siteUrl(request)}/listings/${listing.id}` : "",
      "",
      `Email: ${email}`,
      `Phone: ${phone}`,
      "",
      message || "(No message)"
    ].filter((line, index) => line || index > 1).join("\n")
  });
  return NextResponse.json({ ok: true });
}
