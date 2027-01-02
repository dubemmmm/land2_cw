import { SYSTEM_PROMPT } from "./prompt.js";
import { runTool, TOOLS } from "./tools.js";

// One turn of the chat assistant: send the conversation to the model, run the
// lookups it asks for, hand the results back and ask again, until it answers.
// At most MAX_ROUNDS rounds or MAX_MS per message; on the last round the
// lookups are withheld, so the model has to answer.

const MAX_ROUNDS = 5;
const MAX_MS = 40 * 1000;
const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "anthropic/claude-opus-5.5";

export const chatSettings = () => ({
  key: process.env.OPENROUTER_API_KEY || "",
  model: process.env.CHAT_MODEL || DEFAULT_MODEL,
  // CHAT_API_URL points the assistant at another OpenRouter-compatible endpoint.
  url: process.env.CHAT_API_URL || API_URL
});

export const chatEnabled = () => Boolean(chatSettings().key) && process.env.CHAT_ENABLED !== "0";

// One request to the model, streamed. Calls onText for each piece of the
// answer. Returns { content, toolCalls } once the model has finished.
async function ask(messages, withTools, signal, onText) {
  const { key, model, url } = chatSettings();
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: true, max_tokens: 900, temperature: 0.2, ...(withTools ? { tools: TOOLS } : {}) }),
    signal
  });
  if (!response.ok || !response.body) throw new Error(`model answered ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`);

  let content = "";
  const calls = [];
  let buffer = "";
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }
      if (event.error) throw new Error(`model error: ${event.error.message || JSON.stringify(event.error).slice(0, 200)}`);
      const delta = event.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        content += delta.content;
        onText(delta.content);
      }
      for (const part of delta.tool_calls || []) {
        const at = part.index ?? calls.length;
        calls[at] ||= { id: "", type: "function", function: { name: "", arguments: "" } };
        if (part.id) calls[at].id = part.id;
        if (part.function?.name) calls[at].function.name += part.function.name;
        if (part.function?.arguments) calls[at].function.arguments += part.function.arguments;
      }
    }
  }
  return { content, toolCalls: calls.filter((call) => call?.function.name).map((call, index) => ({ ...call, id: call.id || `call_${index}` })) };
}

// `past`: the stored conversation. `question`: the new user message as the
// model will read it (with its bracketed context). `emit(event)` sends
// { type: "status" | "text" | "reset", ... } to the widget.
// Returns { ok, messages } where messages are the new ones to store.
export async function runTurn({ past, question, emit }) {
  const user = { role: "user", content: question };
  const fresh = [user];
  const started = Date.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), MAX_MS);
  try {
    for (let round = 1; round <= MAX_ROUNDS; round += 1) {
      const lastRound = round === MAX_ROUNDS || Date.now() - started > MAX_MS * 0.75;
      const { content, toolCalls } = await ask([{ role: "system", content: SYSTEM_PROMPT }, ...past, ...fresh], !lastRound, abort.signal, (text) => emit({ type: "text", text }));
      if (!toolCalls.length || lastRound) {
        const answer = content.trim() || "I could not find an answer to that. Try asking in another way, or use Speak to an adviser.";
        if (!content.trim()) emit({ type: "text", text: answer });
        fresh.push({ role: "assistant", content: answer });
        return { ok: true, messages: fresh };
      }
      // Anything the model said before asking for a lookup is a preamble, not the answer.
      if (content) emit({ type: "reset" });
      fresh.push({ role: "assistant", content: content || null, tool_calls: toolCalls });
      for (const call of toolCalls) {
        const { result, status } = await runTool(call.function.name, call.function.arguments);
        if (status) emit({ type: "status", text: status });
        fresh.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    throw new Error("no answer within the rounds allowed");
  } catch (error) {
    console.error("[assistant] turn failed:", error?.message || error);
    // Stored without the unfinished lookups, so the conversation stays usable.
    return { ok: false, messages: [user, { role: "assistant", content: "(The assistant could not answer this message.)" }] };
  } finally {
    clearTimeout(timer);
  }
}
