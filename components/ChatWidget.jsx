"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, MessageCircle, UserRound, X } from "lucide-react";
import { useCurrency } from "@/components/Currency";
import { postJson } from "@/lib/postJson";

// The chat assistant, on every buyer-facing page. It sits above the WhatsApp
// button. Staff pages and the sign-in screens do without it.
const HIDDEN_ON = ["/data", "/admin", "/leads", "/reports", "/signals", "/login", "/signup"];
const STORE = "sq_chat";
const EMPTY = { firstName: "", lastName: "", email: "", phone: "", message: "", website: "", consent: false };

// What the page is about, read from its address.
function pageContext(pathname) {
  const plot = pathname.match(/^\/listings\/([^/]+)$/);
  const area = pathname.match(/^\/locations\/([^/]+)$/);
  const estate = pathname.match(/^\/estates\/([^/]+)$/);
  return {
    listingId: plot ? decodeURIComponent(plot[1]) : "",
    areaId: area ? decodeURIComponent(area[1]) : "",
    estate: estate ? decodeURIComponent(estate[1]).replace(/-/g, " ") : ""
  };
}

function starters(context) {
  if (context.listingId) return ["Tell me about this plot", "How does its price compare with the area?", "Are there similar plots nearby?"];
  if (context.areaId || context.estate) return ["What does land cost here?", "Which plots here have a C of O?", "What is the smallest plot here?"];
  return ["What can ₦500M buy?", "Which areas have plots with a C of O?", "Show me plots asking less than their area"];
}

// The assistant writes a plot's page as /listings/its-id. Each becomes a link.
function withLinks(text) {
  return String(text).split(/(\/listings\/[a-z0-9][a-z0-9-]*)/gi).map((part, index) => (index % 2 ? <Link href={part} key={index}>View this plot</Link> : part));
}

export default function ChatWidget({ enabled = false }) {
  const pathname = usePathname() || "/";
  const { currency } = useCurrency();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // { role, text, failed }
  const [chatId, setChatId] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [full, setFull] = useState(false);
  const [form, setForm] = useState("closed"); // closed | open | sending | sent
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState("");
  const [agent, setAgent] = useState("");
  const list = useRef(null);
  const input = useRef(null);
  const context = pageContext(pathname);

  // A conversation lasts for the browser tab.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(STORE) || "null");
      if (saved?.chatId) {
        setChatId(saved.chatId);
        setMessages(Array.isArray(saved.messages) ? saved.messages : []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (busy) return;
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify({ chatId, messages: messages.slice(-40) }));
    } catch {}
  }, [busy, chatId, messages]);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, status, form, open]);

  useEffect(() => {
    if (open && form === "closed") input.current?.focus();
  }, [open, form]);

  useEffect(() => {
    document.body.classList.toggle("has-chat-open", open);
    return () => document.body.classList.remove("has-chat-open");
  }, [open]);

  if (!enabled || HIDDEN_ON.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null;

  // Changes the reply being written (the last message).
  const reply = (change) => setMessages((all) => all.map((item, index) => (index === all.length - 1 ? change(item) : item)));

  async function ask(text) {
    const question = String(text || "").trim();
    if (!question || busy) return;
    setDraft("");
    setBusy(true);
    setStatus("Thinking");
    setMessages((all) => [...all, { role: "user", text: question }, { role: "assistant", text: "" }]);
    const fail = (error) => reply((item) => ({ ...item, text: error, failed: true }));
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, chatId, page: pathname, currency, ...context })
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        if (body.full) setFull(true);
        fail(body.error || "The assistant could not answer just now. Please try again in a moment.");
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let ended = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          let event;
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }
          if (event.type === "start") setChatId(event.chatId);
          if (event.type === "status") setStatus(event.text);
          if (event.type === "text") {
            setStatus("");
            reply((item) => ({ ...item, text: item.text + event.text }));
          }
          if (event.type === "reset") reply((item) => ({ ...item, text: "" }));
          if (event.type === "error") {
            ended = true;
            fail(event.error);
          }
          if (event.type === "done") ended = true;
        }
      }
      if (!ended) fail("The answer was cut short. Please try again.");
    } catch {
      fail("The assistant could not be reached. Check your connection and try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  function startOver() {
    setMessages([]);
    setChatId("");
    setFull(false);
    setForm("closed");
  }

  const set = (name) => (event) => setValues((now) => ({ ...now, [name]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  async function sendDetails(event) {
    event.preventDefault();
    if (form === "sending") return;
    setForm("sending");
    setProblem("");
    setErrors({});
    const result = await postJson("/api/chat/lead", { ...values, chatId, listingId: context.listingId, areaId: context.areaId });
    if (result.ok) {
      setAgent(result.body.agent || "");
      setValues(EMPTY);
      setForm("sent");
      return;
    }
    setErrors(result.body.errors || {});
    setProblem(result.body.error || "Your details could not be sent. Try again.");
    setForm("open");
  }

  const field = (name, label, type = "text", autoComplete = "off") => (
    <label className={`chat-field ${errors[name] ? "has-error" : ""}`}>
      <span>{label}</span>
      <input type={type} value={values[name]} onChange={set(name)} autoComplete={autoComplete} aria-invalid={Boolean(errors[name])} />
      {errors[name] ? <em>{errors[name]}</em> : null}
    </label>
  );

  return (
    <>
      {!open ? (
        <button type="button" className="chat-open" onClick={() => setOpen(true)} aria-label="Ask the Squaremeter assistant">
          <MessageCircle size={24} aria-hidden="true" />
        </button>
      ) : null}

      {open ? (
        <section className="chat" aria-label="Squaremeter assistant">
          <header className="chat-head">
            <div>
              <h2>Ask about land in Lagos</h2>
              <p>An AI assistant. It answers from the plots listed on this site.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close the assistant"><X size={18} aria-hidden="true" /></button>
          </header>

          <div className="chat-list" ref={list} aria-live="polite">
            {!messages.length ? (
              <div className="chat-start">
                <p>Ask what a budget buys, what land costs in an area, or about any plot.</p>
                {starters(context).map((text) => (
                  <button type="button" key={text} onClick={() => ask(text)}>{text}</button>
                ))}
              </div>
            ) : null}

            {messages.map((item, index) => (
              <div className={`chat-msg is-${item.role} ${item.failed ? "is-failed" : ""}`} key={index}>
                {item.text ? <p>{item.role === "assistant" && !item.failed ? withLinks(item.text) : item.text}</p> : null}
                {item.role === "assistant" && !item.text && busy && index === messages.length - 1 ? <p className="chat-wait">{status || "Thinking"}<i aria-hidden="true" /></p> : null}
              </div>
            ))}

            {form !== "closed" ? (
              <div className="chat-handover">
                {form === "sent" ? (
                  <div className="chat-sent" role="status">
                    <b>Details received</b>
                    <p>{agent ? `${agent} from CW will contact you shortly.` : "A CW adviser will contact you shortly."} We have also emailed you a confirmation.</p>
                    <button type="button" onClick={() => setForm("closed")}>Back to the chat</button>
                  </div>
                ) : (
                  <form onSubmit={sendDetails} noValidate>
                    <b>Speak to an adviser</b>
                    <p>Leave your details and a CW adviser will contact you. They will see what you asked here.</p>
                    <div className="chat-pair">
                      {field("firstName", "First name", "text", "given-name")}
                      {field("lastName", "Last name", "text", "family-name")}
                    </div>
                    {field("email", "Email", "email", "email")}
                    {field("phone", "Phone number", "tel", "tel")}
                    <label className="chat-field">
                      <span>Anything to add (optional)</span>
                      <textarea rows={2} value={values.message} onChange={set("message")} maxLength={600} />
                    </label>
                    <label className="chat-trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} /></label>
                    <label className={`chat-consent ${errors.consent ? "has-error" : ""}`}>
                      <input type="checkbox" checked={values.consent} onChange={set("consent")} />
                      <span>I agree to be contacted by CW Real Estate about land on Squaremeter.</span>
                    </label>
                    {problem ? <p className="chat-problem" role="alert">{problem}</p> : null}
                    <div className="chat-form-actions">
                      <button type="submit" disabled={form === "sending"}>{form === "sending" ? "Sending" : "Send my details"}</button>
                      <button type="button" className="is-quiet" onClick={() => setForm("closed")}>Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            ) : null}
          </div>

          {form === "closed" ? (
            <footer className="chat-foot">
              {full ? (
                <button type="button" className="chat-again" onClick={startOver}>Start a new conversation</button>
              ) : (
                <form onSubmit={(event) => { event.preventDefault(); ask(draft); }}>
                  <textarea
                    ref={input}
                    rows={1}
                    value={draft}
                    maxLength={1000}
                    placeholder="Ask a question"
                    aria-label="Your question"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(draft); } }}
                  />
                  <button type="submit" disabled={busy || !draft.trim()} aria-label="Send"><ArrowUp size={18} aria-hidden="true" /></button>
                </form>
              )}
              <div className="chat-links">
                <button type="button" onClick={() => setForm("open")}><UserRound size={15} aria-hidden="true" />Speak to an adviser</button>
                {messages.length ? <button type="button" className="is-quiet" onClick={startOver} disabled={busy}>New chat</button> : null}
              </div>
            </footer>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
