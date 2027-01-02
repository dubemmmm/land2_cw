"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { postJson } from "@/lib/postJson";

const EMPTY = { firstName: "", lastName: "", email: "", phone: "", message: "", website: "", consent: false };

// Campaign tags (utm_*) the visitor arrived with, kept for the session by components/LeadTags.jsx.
function campaignTags() {
  try {
    return JSON.parse(window.sessionStorage.getItem("sq_utm") || "{}");
  } catch {
    return {};
  }
}

// The enquiry form, the same on every page that has one. `source` says which
// page it is on (plot, area, estate or budget); `context` is put ahead of the
// visitor's message, for what the page already knows (their budget, say).
export default function EnquiryForm({ source = "plot", listingId = "", areaId = "", subject = "", title, lead = "", hint = "Tell us about your interest in this plot (optional)", consentFor = "this plot", context = "" }) {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState("idle"); // idle | sending | sent
  const [problem, setProblem] = useState("");
  const [agent, setAgent] = useState("");
  const set = (name) => (event) => setValues((now) => ({ ...now, [name]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  async function send(event) {
    event.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setProblem("");
    const message = [context, values.message.trim()].filter(Boolean).join("\n\n");
    const result = await postJson("/api/leads", { ...values, message, source, listingId, areaId, subject, tracking: campaignTags() });
    if (result.ok) {
      setAgent(result.body.agent || "");
      setState("sent");
      setValues(EMPTY);
      setErrors({});
      return;
    }
    setState("idle");
    setErrors(result.body.errors || {});
    setProblem(result.body.error || "The enquiry was not sent. Try again.");
  }

  const field = (name, label, props) => (
    <label className={`enq-field ${errors[name] ? "has-error" : ""}`}>
      <span>{label}</span>
      <input value={values[name]} onChange={set(name)} aria-invalid={errors[name] ? "true" : undefined} aria-describedby={errors[name] ? `enq-${name}-error` : undefined} {...props} />
      {errors[name] ? <em id={`enq-${name}-error`}>{errors[name]}</em> : null}
    </label>
  );

  return (
    <section className="enq" id="enquire" aria-labelledby="enq-title">
      <div className="enq-lead">
        <h2 id="enq-title">{source === "budget" ? "Send me" : "Ask about"} <i>{title}</i></h2>
        <p>{lead || "Tell us what you would like to know: photos, the exact location, the title document or a visit."} A CW adviser will contact you within 2 business hours.</p>
      </div>

      {state === "sent" ? (
        <div className="enq-done" role="status">
          <h3>Enquiry received</h3>
          <p>Thank you. {agent || "An adviser"} will call or message you within 2 business hours, Monday to Friday, 8am to 6pm. We have emailed you a confirmation with their contact details.</p>
          <button type="button" onClick={() => setState("idle")}>Send another enquiry</button>
        </div>
      ) : (
        <form className="enq-form" onSubmit={send} noValidate>
          {field("firstName", "First name", { type: "text", name: "firstName", autoComplete: "given-name", placeholder: "First name", required: true })}
          {field("lastName", "Last name", { type: "text", name: "lastName", autoComplete: "family-name", placeholder: "Last name", required: true })}
          {field("email", "Email", { type: "email", name: "email", autoComplete: "email", placeholder: "Your email address", required: true })}
          <div>
            {field("phone", "Phone", { type: "tel", name: "phone", autoComplete: "tel", placeholder: "WhatsApp number preferred", required: true })}
            <p className="enq-note"><Lock size={13} aria-hidden="true" />Only your adviser will use it, to reach you about this enquiry. We never share or sell it.</p>
          </div>
          <label className="enq-field is-wide">
            <span>Message</span>
            <textarea name="message" rows={3} value={values.message} onChange={set("message")} placeholder={hint} />
          </label>
          {/* Not for people: left empty by a real visitor. */}
          <label className="enq-trap" aria-hidden="true">Website<input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} /></label>
          <label className={`enq-consent is-wide ${errors.consent ? "has-error" : ""}`}>
            <input type="checkbox" name="consent" checked={values.consent} onChange={set("consent")} required />
            <span>I agree to be contacted by CW Real Estate about {consentFor} and related services.</span>
          </label>
          <div className="enq-send is-wide">
            <button type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send enquiry"}</button>
            <small>Your details are kept private.</small>
          </div>
          {problem ? <p className="enq-problem is-wide" role="alert">{problem}</p> : null}
        </form>
      )}
    </section>
  );
}
