import crypto from "node:crypto";
import { getDb } from "../database.js";

// Conversations with the chat assistant. Each message is kept as the model was
// sent it (payload), so the next question continues from the same history.

const parse = (value) => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

// The conversation for a chat id, made on its first message. A chat id that
// belongs to another browser is not handed over: a new conversation is started.
export async function openConversation(id, visit, page) {
  const db = await getDb();
  const found = id ? await db.get("SELECT id, visit, lead_id AS leadId FROM chat_conversations WHERE id = ?", id) : null;
  if (found && found.visit === visit) return found;
  const fresh = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.run("INSERT INTO chat_conversations (id, visit, page, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", fresh, visit, page, now, now);
  return { id: fresh, visit, leadId: "" };
}

export async function getConversation(id) {
  return (await getDb()).get("SELECT id, visit, page, lead_id AS leadId, created_at AS createdAt, updated_at AS updatedAt FROM chat_conversations WHERE id = ?", id);
}

// The messages as the model is sent them, oldest first.
export async function history(conversationId) {
  const rows = await (await getDb()).all("SELECT payload FROM chat_messages WHERE conversation_id = ? ORDER BY seq", conversationId);
  return rows.map((row) => parse(row.payload)).filter(Boolean);
}

// The messages for a person to read: what was asked, what was looked up, what was answered.
export async function transcript(conversationId) {
  const rows = await (await getDb()).all("SELECT role, content, payload, created_at AS createdAt FROM chat_messages WHERE conversation_id = ? ORDER BY seq", conversationId);
  return rows.map((row) => ({ role: row.role, content: row.content, createdAt: row.createdAt, lookups: (parse(row.payload)?.tool_calls || []).map((call) => `${call.function?.name}(${call.function?.arguments || ""})`) }));
}

export async function countQuestions(conversationId) {
  const row = await (await getDb()).get("SELECT COUNT(*) AS n FROM chat_messages WHERE conversation_id = ? AND role = 'user'", conversationId);
  return Number(row?.n) || 0;
}

// The visitor's own words, newest last, without the bracketed context line.
export async function lastQuestions(conversationId, limit = 10) {
  const rows = await (await getDb()).all("SELECT content FROM chat_messages WHERE conversation_id = ? AND role = 'user' ORDER BY seq DESC LIMIT ?", conversationId, limit);
  return rows.map((row) => row.content).reverse();
}

// `messages`: [{ payload, content }] where content is what a person would read.
export async function saveMessages(conversationId, messages) {
  if (!messages.length) return;
  const db = await getDb();
  const last = await db.get("SELECT MAX(seq) AS seq FROM chat_messages WHERE conversation_id = ?", conversationId);
  let seq = Number(last?.seq) || 0;
  const now = new Date().toISOString();
  for (const message of messages) {
    seq += 1;
    await db.run(
      "INSERT INTO chat_messages (id, conversation_id, seq, role, content, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      crypto.randomUUID(), conversationId, seq, message.payload.role, message.content ?? "", JSON.stringify(message.payload), now
    );
  }
  await db.run("UPDATE chat_conversations SET updated_at = ? WHERE id = ?", now, conversationId);
}

export async function linkLead(conversationId, leadId) {
  await (await getDb()).run("UPDATE chat_conversations SET lead_id = ? WHERE id = ?", leadId, conversationId);
}
