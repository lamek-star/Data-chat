// Confirming receipt in person, with no internet (migrations/0011).
//
// 1. The sender's phone shows a question QR (DCR1, shared/receiptProof.js).
// 2. The receiver scans it, answers, and their phone shows an answer QR
//    (DCR2) signed with an ECDSA P-256 key that never leaves that phone.
// 3. The sender scans the answer: the record is marked received at once,
//    offline. Back online, the sender's app uploads the answer here, and it
//    is recorded only if the signature matches the receiver's registered key
//    and the question exactly. A forged answer is refused.
import { ApiError } from "./data.js";
import { answerMessage, signatureFromB64 } from "./receiptProof.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFERENCE = /^[A-Za-z0-9._-]{1,64}$/;
const CURRENCY = /^[A-Z0-9]{2,6}$/;
const KEY_ID = /^[A-Za-z0-9_-]{8,64}$/;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const MAX_KEYS_PER_MEMBER = 5;
const ECDSA = { name: "ECDSA", namedCurve: "P-256" };

/** The phone registers the public half of its signing key (the private half never leaves it). */
export async function registerDeviceKey(env, user, { keyId, jwk } = {}, now = Date.now()) {
  if (!KEY_ID.test(String(keyId ?? ""))) throw new ApiError(400, "Invalid key id.");
  const pub = jwk && typeof jwk === "object" ? jwk : null;
  if (!pub || pub.kty !== "EC" || pub.crv !== "P-256" || typeof pub.x !== "string" || typeof pub.y !== "string" || "d" in pub)
    throw new ApiError(400, "Only a public P-256 key is accepted.");
  const publicJwk = { kty: "EC", crv: "P-256", x: pub.x, y: pub.y };
  try {
    await crypto.subtle.importKey("jwk", publicJwk, ECDSA, false, ["verify"]);
  } catch {
    throw new ApiError(400, "That key can't be used.");
  }
  const existing = await env.DB.prepare("SELECT 1 FROM receipt_device_keys WHERE user_id = ? AND key_id = ?").bind(user.id, keyId).first();
  if (existing) return { keyId, registered: true };
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM receipt_device_keys WHERE user_id = ?").bind(user.id).first();
  // Keep the newest few phones: the oldest key makes room.
  if (Number(count?.n) >= MAX_KEYS_PER_MEMBER)
    await env.DB.prepare(
      "DELETE FROM receipt_device_keys WHERE user_id = ? AND key_id = (SELECT key_id FROM receipt_device_keys WHERE user_id = ? ORDER BY created_at ASC LIMIT 1)",
    ).bind(user.id, user.id).run();
  await env.DB.prepare("INSERT INTO receipt_device_keys (user_id, key_id, public_jwk, created_at) VALUES (?, ?, ?, ?)")
    .bind(user.id, keyId, JSON.stringify(publicJwk), now).run();
  return { keyId, registered: true };
}

/** The sender uploads a receiver's signed in-person answer, scanned while offline. */
export async function recordOfflineReceipt(env, user, body = {}, now = Date.now()) {
  const reference = String(body.reference ?? "").trim();
  const nonce = String(body.nonce ?? "");
  const amount = Number(body.amount);
  const currency = String(body.currency ?? "").trim().toUpperCase();
  const answer = body.answer && typeof body.answer === "object" ? body.answer : null;
  if (!REFERENCE.test(reference) || !NONCE.test(nonce) || !Number.isFinite(amount) || amount <= 0 || !CURRENCY.test(currency) || !answer)
    throw new ApiError(400, "This confirmation can't be read.");
  // The answer must be to this sender's own question, unchanged.
  if (answer.r !== reference || answer.n !== nonce || Number(answer.a) !== amount || String(answer.c).toUpperCase() !== currency)
    throw new ApiError(400, "This answer is for a different transaction.");
  if (!UUID.test(String(answer.u ?? "")) || answer.u === user.id) throw new ApiError(400, "Unknown receiver.");
  if (!KEY_ID.test(String(answer.k ?? "")) || typeof answer.sig !== "string") throw new ApiError(400, "This confirmation isn't signed.");
  const t = Number(answer.t);
  if (!Number.isFinite(t) || t > now + 10 * 60_000 || t < now - 90 * 24 * 60 * 60_000) throw new ApiError(400, "This confirmation's time is not valid.");

  const already = await env.DB.prepare("SELECT id, status FROM receipt_requests WHERE sender_id = ? AND nonce = ?").bind(user.id, nonce).first();
  if (already) return { id: already.id, status: already.status, verified: true, duplicate: true };

  const keyRow = await env.DB.prepare("SELECT public_jwk FROM receipt_device_keys WHERE user_id = ? AND key_id = ?").bind(answer.u, answer.k).first();
  // The receiver's phone may not have been online yet to register its key: the app retries later.
  if (!keyRow) throw new ApiError(409, "The receiver's phone hasn't connected yet. This will be checked automatically later.");
  let valid = false;
  try {
    const key = await crypto.subtle.importKey("jwk", JSON.parse(keyRow.public_jwk), ECDSA, false, ["verify"]);
    valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signatureFromB64(answer.sig), new TextEncoder().encode(answerMessage(answer)));
  } catch {
    valid = false;
  }
  if (!valid) throw new ApiError(422, "This confirmation's signature doesn't match the receiver. It was not recorded.");

  const id = crypto.randomUUID();
  const status = answer.ok ? "received" : "not_received";
  await env.DB.prepare(
    `INSERT INTO receipt_requests (id, sender_id, recipient_id, reference, amount, currency, status, created_at, responded_at, method, nonce, proof)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_person', ?, ?)`,
  ).bind(id, user.id, answer.u, reference, amount, currency, status, now, t, nonce, JSON.stringify(answer)).run();
  return { id, status, verified: true };
}
