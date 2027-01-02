import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getConversation, transcript } from "@/lib/assistant/store";
import { canSee, leadViewer } from "@/lib/leadAccess";
import { getLead } from "@/lib/leads";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chat transcript — Squaremeter by CW" };

const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

// What a visitor asked the assistant before asking for an adviser. The admin
// can read any; an agent can read the chat behind one of their own leads.
export default async function ChatTranscriptPage({ params }) {
  const { id } = await params;
  const viewer = await leadViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/leads/chats/${id}`)}`);
  const conversation = await getConversation(String(id));
  if (!conversation) notFound();
  const lead = conversation.leadId ? await getLead(conversation.leadId) : null;
  if (!viewer.admin && !canSee(viewer, lead)) notFound();
  const messages = (await transcript(conversation.id)).filter((message) => message.role !== "tool");

  return (
    <AppShell active="leads">
      <article className="chat-log">
        <Link href={lead ? `/leads?lead=${lead.id}` : "/leads"}>Back to {lead ? "the lead" : "leads"}</Link>
        <h1>Chat transcript</h1>
        <p>
          Started {when(conversation.createdAt)} (Lagos time){conversation.page ? ` on ${conversation.page}` : ""}.
          {lead ? ` Lead: ${lead.firstName} ${lead.lastName}, ${lead.subject}.` : " No lead was made from this chat."}
        </p>
        <ol>
          {messages.map((message, index) => (
            <li className={message.role === "user" ? "is-user" : ""} key={index}>
              <small>{message.role === "user" ? "Visitor" : "Assistant"}, {when(message.createdAt)}</small>
              {message.content ? <p>{message.content}</p> : null}
              {message.lookups.map((lookup, at) => <code key={at}>Looked up: {lookup}</code>)}
            </li>
          ))}
        </ol>
      </article>
    </AppShell>
  );
}
