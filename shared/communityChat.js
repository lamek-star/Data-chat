// Group chat inside communities (migrations/0010), like a WhatsApp group:
// members send text and voice notes, see who's in the group, and see join /
// leave notices. Only members of an active community can read or write;
// everyone else gets 403, whatever id they try.
import { ApiError } from "./data.js";
import { notifyLater } from "./push.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_-]{6,64}$/;
const MAX_TEXT = 4000;
const MAX_VOICE_BYTES = 1_200_000; // about a minute of compressed audio as a data URL
const PER_MINUTE = 30;
const PAGE = 200;

async function memberOf(env, user, id) {
  if (!ID.test(String(id || ""))) throw new ApiError(400, "Unknown community.");
  const row = await env.DB.prepare(
    `SELECT c.id, c.name, m.role FROM communities c
       LEFT JOIN community_members m ON m.community_id = c.id AND m.user_id = ?
      WHERE c.id = ? AND c.status = 'active'`,
  ).bind(user.id, id).first();
  if (!row) throw new ApiError(404, "Community not found.");
  if (!row.role) throw new ApiError(403, `Join ${row.name} to see and send its messages.`);
  return row;
}

const messageRow = (r) => ({
  id: r.id,
  kind: r.kind,
  body: r.body,
  senderId: r.sender_id,
  senderName: r.sender_name || (r.kind === "notice" ? "" : "Former member"),
  createdAt: r.created_at,
});

/** Messages after `since` (ms), oldest first; the latest page when since is empty. */
export async function listGroupMessages(env, user, { id, since } = {}) {
  await memberOf(env, user, id);
  const after = Number.isFinite(Number(since)) && Number(since) > 0 ? Number(since) : null;
  const { results } = after
    ? await env.DB.prepare(
        `SELECT m.*, u.display_name AS sender_name FROM community_messages m LEFT JOIN users u ON u.id = m.sender_id
          WHERE m.community_id = ? AND m.created_at > ? ORDER BY m.created_at ASC LIMIT ${PAGE}`,
      ).bind(id, after).all()
    : await env.DB.prepare(
        `SELECT * FROM (SELECT m.*, u.display_name AS sender_name FROM community_messages m LEFT JOIN users u ON u.id = m.sender_id
          WHERE m.community_id = ? ORDER BY m.created_at DESC LIMIT ${PAGE}) ORDER BY created_at ASC`,
      ).bind(id).all();
  return results.map(messageRow);
}

/** A member posts text or a voice note. Other members get a push: who wrote, never the text. */
export async function sendGroupMessage(env, user, body = {}, now = Date.now()) {
  const group = await memberOf(env, user, body.id);
  const messageId = String(body.messageId ?? "");
  if (!UUID.test(messageId)) throw new ApiError(400, "Message id must be a UUID.");
  let kind = "text";
  let content;
  if (body.voice) {
    kind = "voice";
    content = String(body.voice);
    if (!/^data:audio\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,[A-Za-z0-9+/=]+$/i.test(content))
      throw new ApiError(400, "That voice note can't be sent.");
    if (content.length > MAX_VOICE_BYTES) throw new ApiError(413, "Voice note is too long. Keep it under about a minute.");
  } else {
    content = String(body.text ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
    if (!content) throw new ApiError(400, "Write a message first.");
    if (content.length > MAX_TEXT) throw new ApiError(413, `Messages can be at most ${MAX_TEXT} characters.`);
  }
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM community_messages WHERE sender_id = ? AND created_at > ?",
  ).bind(user.id, now - 60_000).first();
  if (Number(recent?.n) >= PER_MINUTE) throw new ApiError(429, "You're sending too fast. Wait a moment.");
  try {
    await env.DB.prepare(
      "INSERT INTO community_messages (id, community_id, sender_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(messageId, group.id, user.id, kind, content, now).run();
  } catch (error) {
    if (/UNIQUE|PRIMARY KEY/i.test(error.message)) throw new ApiError(409, "This message was already sent.");
    throw error;
  }
  const { results: others } = await env.DB.prepare(
    "SELECT user_id FROM community_members WHERE community_id = ? AND user_id <> ? LIMIT 500",
  ).bind(group.id, user.id).all();
  for (const { user_id: to } of others)
    notifyLater(env, to, {
      title: group.name,
      body: `${user.display_name || "A member"}: ${kind === "voice" ? "Voice message" : "New message"}`,
      tag: `group-${group.id}`,
      url: `/?page=portal&group=${encodeURIComponent(group.id)}`,
    });
  return messageRow({ id: messageId, kind, body: content, sender_id: user.id, sender_name: user.display_name, created_at: now });
}

/** Who's in the group (members only can ask). */
export async function listGroupMembers(env, user, { id } = {}) {
  await memberOf(env, user, id);
  const { results } = await env.DB.prepare(
    `SELECT m.user_id, m.role, m.joined_at, u.display_name, u.username, u.country
       FROM community_members m JOIN users u ON u.id = m.user_id
      WHERE m.community_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, u.display_name LIMIT 1000`,
  ).bind(id).all();
  return results.map((r) => ({
    userId: r.user_id,
    name: r.display_name || "Member",
    username: r.username || "",
    country: r.country || "",
    role: r.role,
    joinedAt: r.joined_at,
    you: r.user_id === user.id,
  }));
}

/** "Ana joined", "Ben left": a line in the group's chat. Never fails the action that caused it. */
export async function postNotice(env, communityId, text, now = Date.now()) {
  try {
    await env.DB.prepare(
      "INSERT INTO community_messages (id, community_id, sender_id, kind, body, created_at) VALUES (?, ?, NULL, 'notice', ?, ?)",
    ).bind(crypto.randomUUID(), communityId, String(text).slice(0, 200), now).run();
  } catch {
    /* a missing notice is not worth failing a join for */
  }
}
