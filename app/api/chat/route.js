import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { chatEnabled, runTurn } from "@/lib/assistant/run";
import { countQuestions, history, openConversation, saveMessages } from "@/lib/assistant/store";
import { clientIp, crossSiteResponse, withFaults } from "@/lib/auth";
import { getListingStats } from "@/lib/listingStats";
import { getLandListing } from "@/lib/listingStore";
import { getNeighborhood } from "@/lib/neighborhoodStore";
import { allowAttempt } from "@/lib/userStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const VISIT_COOKIE = "sq_visit";
const MAX_CHARS = 1000;
const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const limit = (name, fallback) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);
const refuse = (error, status = 429) => NextResponse.json({ error }, { status });

// A visitor's message to the chat assistant. The answer is streamed back as
// lines of JSON: { type: "status" | "text" | "reset" | "done" | "error" }.
export const POST = withFaults(async (request) => {
  const refused = crossSiteResponse(request);
  if (refused) return refused;
  if (!chatEnabled()) return refuse("The assistant is not available at the moment.", 503);

  const body = await request.json().catch(() => ({}));
  const message = String(body.message ?? "").trim();
  if (!message) return refuse("Type a question first.", 400);
  if (message.length > MAX_CHARS) return refuse(`Keep a message under ${MAX_CHARS.toLocaleString("en-US")} characters.`, 400);

  // Per visitor: a few a minute and a day's allowance. A script that drops the
  // cookie is held by its connection, and the whole site has a daily ceiling
  // as a backstop on spending.
  const ip = clientIp(request);
  const known = clean(request.cookies.get(VISIT_COOKIE)?.value, 64);
  const visit = known || crypto.randomUUID();
  const perMinute = limit("CHAT_PER_MINUTE", 8);
  const perDay = limit("CHAT_PER_DAY", 40);
  if (!(await allowAttempt(`chat-min:${visit}`, perMinute, MINUTE))) return refuse("You are sending messages quickly. Wait a minute and try again.");
  if (!(await allowAttempt(`chat-day:${visit}`, perDay, DAY))) return refuse("You have reached today's limit for the assistant. Use Speak to an adviser and we will pick it up from here.");
  if (!(await allowAttempt(`chat-ip:${ip}`, perDay * 5, DAY))) return refuse("Too many messages have come from your connection today. Use Speak to an adviser instead.");
  if (!(await allowAttempt("chat-site", limit("CHAT_SITE_PER_DAY", 1500), DAY))) return refuse("The assistant is busy today. Use Speak to an adviser and we will get back to you.");

  const page = clean(body.page, 200);
  const conversation = await openConversation(clean(body.chatId, 64), visit, page);
  if ((await countQuestions(conversation.id)) >= limit("CHAT_PER_CONVERSATION", 20)) {
    return NextResponse.json({ error: "This conversation has reached its length. Start a new one, or use Speak to an adviser.", full: true }, { status: 429 });
  }

  // Context goes in square brackets above the visitor's words: today's date,
  // what they are looking at, and the currency they are viewing prices in.
  const listing = body.listingId ? await getLandListing(clean(body.listingId, 160)) : null;
  const area = !listing && body.areaId ? await getNeighborhood(clean(body.areaId, 80)) : null;
  const estate = !listing && !area ? clean(body.estate, 80) : "";
  const fx = (await getListingStats()).fx;
  const context = [
    `Today is ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" })}.`,
    listing ? `The visitor is viewing the plot "${clean(listing.title, 140)}" in ${listing.neighborhoodName} (id ${listing.id}).` : "",
    area ? `The visitor is viewing the neighbourhood ${area.name}.` : "",
    estate ? `The visitor is viewing the estate ${estate}.` : "",
    body.currency === "USD" && fx?.rate ? `The visitor views prices in US dollars, at ${Math.round(fx.rate).toLocaleString("en-US")} naira to the dollar.` : "The visitor views prices in naira."
  ].filter(Boolean).join(" ");
  const question = `[${context}]\n${message}`;
  const past = await history(conversation.id);

  const encoder = new TextEncoder();
  let open = true;
  let send = () => {};
  let close = () => {};
  const stream = new ReadableStream({
    start(controller) {
      send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      close = () => {
        if (!open) return;
        open = false;
        try {
          controller.close();
        } catch {}
      };
    },
    // The visitor left. The turn carries on and is stored all the same.
    cancel() {
      open = false;
    }
  });

  const turn = (async () => {
    send({ type: "start", chatId: conversation.id });
    const { ok, messages } = await runTurn({ past, question, emit: send });
    // The visitor's message is kept as they typed it, for people to read; the
    // payload keeps the bracketed context for the model.
    await saveMessages(conversation.id, messages.map((payload, index) => ({ payload, content: index === 0 ? message : typeof payload.content === "string" && payload.role !== "tool" ? payload.content : "" })));
    send(ok ? { type: "done" } : { type: "error", error: "The assistant could not answer just now. Please try again in a moment, or use Speak to an adviser." });
    close();
  })().catch((error) => {
    console.error("[assistant] turn not stored:", error);
    send({ type: "error", error: "Something went wrong. Please try again." });
    close();
  });
  after(() => turn);

  const headers = new Headers({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
  if (!known) headers.append("Set-Cookie", `${VISIT_COOKIE}=${visit}; Path=/; Max-Age=${60 * 60 * 24 * 30}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  return new Response(stream, { headers });
});

// Whether the widget should show at all.
export async function GET() {
  return NextResponse.json({ enabled: chatEnabled() });
}
