// Payment receipt confirmations (migrations/0009).
//
// The sender asks a DataChat contact to confirm a payment arrived. The
// receiver sees only the reference and the amount: never the sender's
// record (names, phones, account, rate, security key, notes). The receiver
// answers "received" or "not received" once; the sender's app reads the
// answer back (listReceipts "sent") and updates its own record, because the
// record lives only in the sender's synced data, which the server never edits.
import { ApiError } from "./data.js";
import { notifyLater } from "./push.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFERENCE = /^[A-Za-z0-9._-]{1,64}$/;
const CURRENCY = /^[A-Z0-9]{2,6}$/;
const MAX_PENDING_PER_SENDER = 100;
const MAX_NOTE = 200;

const cleanNote = (value) =>
  String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NOTE);
const money = (amount, currency) =>
  `${currency} ${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Sender: ask `recipientId` to confirm they received `amount currency` for `reference`. */
export async function createReceipt(env, user, body = {}, now = Date.now()) {
  const recipientId = String(body.recipientId ?? "");
  const reference = String(body.reference ?? "").trim();
  const amount = Number(body.amount);
  const currency = String(body.currency ?? "").trim().toUpperCase();
  if (!UUID.test(recipientId)) throw new ApiError(400, "Choose a DataChat contact.");
  if (recipientId === user.id) throw new ApiError(400, "You cannot ask yourself to confirm.");
  if (!REFERENCE.test(reference)) throw new ApiError(400, "This transaction reference can't be used.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) throw new ApiError(400, "The amount must be a positive number.");
  if (!CURRENCY.test(currency)) throw new ApiError(400, "The currency must be a code like USD or ETB.");
  const recipient = await env.DB.prepare("SELECT id, status FROM users WHERE id = ?").bind(recipientId).first();
  if (!recipient || recipient.status === "suspended") throw new ApiError(404, "This contact isn't on DataChat.");
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM receipt_requests WHERE sender_id = ? AND status = 'pending'")
    .bind(user.id).first();
  if ((pending?.n ?? 0) >= MAX_PENDING_PER_SENDER)
    throw new ApiError(429, "You have too many confirmations waiting. Wait for answers first.");

  const id = crypto.randomUUID();
  const messageId = crypto.randomUUID();
  const summary = { id, reference, amount, currency };
  const message = {
    content: `Please confirm you received ${money(amount, currency)} (${reference}).`,
    receiptRequest: summary,
  };
  await env.DB.batch([
    // Asking again for the same transaction replaces the earlier question.
    env.DB.prepare(
      "UPDATE receipt_requests SET status = 'cancelled', responded_at = ? WHERE sender_id = ? AND reference = ? AND status = 'pending'",
    ).bind(now, user.id, reference),
    env.DB.prepare(
      "INSERT INTO receipt_requests (id, sender_id, recipient_id, reference, amount, currency, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
    ).bind(id, user.id, recipientId, reference, amount, currency, now),
    // The question arrives in the chat like any message.
    env.DB.prepare(
      "INSERT INTO direct_messages (id, sender_id, recipient_id, payload, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(messageId, user.id, recipientId, JSON.stringify(message), now),
  ]);
  notifyLater(env, recipientId, {
    title: user.display_name || "DataChat",
    body: "Asks you to confirm a payment you received",
    tag: `receipt-${user.id}`,
    url: `/?chat=${user.id}`,
  });
  return { receipt: { ...summary, status: "pending", createdAt: now }, messageId };
}

/**
 * "sent": the sender's requests with the answers (no amount needed, the
 * sender has the record). "inbox": the receiver's view: reference, amount,
 * who asked, status. Nothing else is stored, so nothing else can leak.
 */
export async function listReceipts(env, user, box) {
  if (box === "sent") {
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.reference, r.status, r.note, r.method, r.created_at, r.responded_at, u.display_name AS recipient_name
       FROM receipt_requests r JOIN users u ON u.id = r.recipient_id
       WHERE r.sender_id = ? ORDER BY r.created_at DESC LIMIT 500`,
    ).bind(user.id).all();
    return results.map((r) => ({
      id: r.id,
      reference: r.reference,
      status: r.status,
      note: r.note || "",
      recipientName: r.recipient_name || "Receiver",
      method: r.method || "chat",
      createdAt: r.created_at,
      respondedAt: r.responded_at,
    }));
  }
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.reference, r.amount, r.currency, r.status, r.created_at, r.responded_at, r.sender_id, u.display_name AS sender_name
     FROM receipt_requests r JOIN users u ON u.id = r.sender_id
     WHERE r.recipient_id = ? ORDER BY r.created_at DESC LIMIT 200`,
  ).bind(user.id).all();
  return results.map((r) => ({
    id: r.id,
    reference: r.reference,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    senderId: r.sender_id,
    senderName: r.sender_name || "A member",
    createdAt: r.created_at,
    respondedAt: r.responded_at,
  }));
}

/** Receiver: answer once. Only the person the request was sent to can answer. */
export async function respondReceipt(env, user, { id, received, note } = {}, now = Date.now()) {
  if (!UUID.test(String(id ?? ""))) throw new ApiError(400, "Unknown confirmation.");
  if (typeof received !== "boolean") throw new ApiError(400, "Say whether you received it.");
  const row = await env.DB.prepare("SELECT * FROM receipt_requests WHERE id = ? AND recipient_id = ?").bind(id, user.id).first();
  if (!row) throw new ApiError(404, "Unknown confirmation.");
  if (row.status !== "pending")
    throw new ApiError(409, row.status === "cancelled" ? "The sender withdrew this request." : "You already answered this.");
  const status = received ? "received" : "not_received";
  const result = await env.DB.prepare(
    "UPDATE receipt_requests SET status = ?, note = ?, responded_at = ? WHERE id = ? AND recipient_id = ? AND status = 'pending'",
  ).bind(status, cleanNote(note) || null, now, id, user.id).run();
  if (!result.meta?.changes) throw new ApiError(409, "You already answered this.");
  notifyLater(env, row.sender_id, {
    title: received ? "Payment received" : "Payment not received",
    body: `${user.display_name || "The receiver"} ${received ? "confirmed" : "says they did not receive"} ${row.reference}`,
    tag: `receipt-${row.reference}`,
    url: "/?page=records",
  });
  return { id, status, respondedAt: now };
}

/** Sender: withdraw a request that hasn't been answered yet. */
export async function cancelReceipt(env, user, { id } = {}, now = Date.now()) {
  if (!UUID.test(String(id ?? ""))) throw new ApiError(400, "Unknown confirmation.");
  const result = await env.DB.prepare(
    "UPDATE receipt_requests SET status = 'cancelled', responded_at = ? WHERE id = ? AND sender_id = ? AND status = 'pending'",
  ).bind(now, id, user.id).run();
  if (!result.meta?.changes) throw new ApiError(409, "This request was already answered or withdrawn.");
  return { id, status: "cancelled" };
}
