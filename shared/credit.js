// Community credit (migrations/0012).
//
// A group's owner (or a DataChat admin) gives a member credit in one
// currency. When the member delivers a transaction, its amount is deducted;
// the owner records repayments, which restore it. The balance is the sum of
// an append-only list of entries in whole cents: never a number a phone can
// set. A delivery is written only if the balance covers it, in the same SQL
// statement, so two deliveries at once can't overdraw the credit, and the
// same transaction can't be deducted twice.
import { ApiError } from "./data.js";
import { notifyLater } from "./push.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_-]{6,64}$/;
const REFERENCE = /^[A-Za-z0-9._-]{1,64}$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_MINOR = 10_000_000_000; // 100 million in whole units

const minor = (value, label = "Amount") => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new ApiError(400, `${label} must be more than zero.`);
  const cents = Math.round(n * 100);
  if (cents < 1 || cents > MAX_MINOR) throw new ApiError(400, `${label} is out of range.`);
  return cents;
};
const currencyOf = (value) => {
  const code = String(value ?? "").trim().toUpperCase();
  if (!CURRENCY.test(code)) throw new ApiError(400, "Currency must be a code like AED or ETB.");
  return code;
};
const note = (value) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || null;
const money = (cents, currency) => `${currency} ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

async function community(env, id) {
  if (!ID.test(String(id ?? ""))) throw new ApiError(400, "Unknown community.");
  const row = await env.DB.prepare("SELECT * FROM communities WHERE id = ? AND status = 'active'").bind(id).first();
  if (!row) throw new ApiError(404, "Community not found.");
  return row;
}
/** The group's owner manages credit; DataChat admins manage it for the main communities and any group. */
const canManage = (user, c) => c.owner_id === user.id || user.role === "admin";
async function isMember(env, communityId, userId) {
  return Boolean(await env.DB.prepare("SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?").bind(communityId, userId).first());
}
async function balanceOf(env, lineId) {
  const row = await env.DB.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS b FROM credit_entries WHERE line_id = ?").bind(lineId).first();
  return Number(row?.b) || 0;
}
async function lineWithCommunity(env, lineId) {
  if (!UUID.test(String(lineId ?? ""))) throw new ApiError(400, "Unknown credit.");
  const line = await env.DB.prepare(
    `SELECT l.*, c.name AS community_name, c.owner_id, c.status AS community_status, u.display_name AS member_name
       FROM credit_lines l JOIN communities c ON c.id = l.community_id JOIN users u ON u.id = l.member_id WHERE l.id = ?`,
  ).bind(lineId).first();
  if (!line) throw new ApiError(404, "Unknown credit.");
  return line;
}
const entryRow = (e) => ({
  id: e.id,
  kind: e.kind,
  amount: e.amount_minor / 100,
  reference: e.reference || "",
  note: e.note || "",
  by: e.by_name || "",
  createdAt: e.created_at,
});
async function entriesOf(env, lineId, limit = 30) {
  const { results } = await env.DB.prepare(
    `SELECT e.*, u.display_name AS by_name FROM credit_entries e LEFT JOIN users u ON u.id = e.created_by
      WHERE e.line_id = ? ORDER BY e.created_at DESC, e.rowid DESC LIMIT ?`,
  ).bind(lineId, limit).all();
  return results.map(entryRow);
}
async function lineSummary(env, l) {
  const { results } = await env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN amount_minor > 0 THEN amount_minor END), 0) AS given,
            COALESCE(-SUM(CASE WHEN kind = 'delivery' THEN amount_minor END), 0) AS delivered,
            COALESCE(SUM(amount_minor), 0) AS balance
       FROM credit_entries WHERE line_id = ?`,
  ).bind(l.id).all();
  const s = results[0] || {};
  return {
    id: l.id,
    communityId: l.community_id,
    communityName: l.community_name,
    memberId: l.member_id,
    memberName: l.member_name,
    currency: l.currency,
    status: l.status,
    available: (Number(s.balance) || 0) / 100,
    given: (Number(s.given) || 0) / 100,
    delivered: (Number(s.delivered) || 0) / 100,
  };
}

/** The member's own credit, in every community, with recent entries. */
export async function myCredit(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT l.*, c.name AS community_name, u.display_name AS member_name FROM credit_lines l
       JOIN communities c ON c.id = l.community_id JOIN users u ON u.id = l.member_id
      WHERE l.member_id = ? AND c.status = 'active' ORDER BY l.created_at ASC`,
  ).bind(user.id).all();
  return Promise.all(results.map(async (l) => ({ ...(await lineSummary(env, l)), entries: await entriesOf(env, l.id) })));
}

/** For the owner: every member of the group, with their credit. */
export async function communityCredit(env, user, { id } = {}) {
  const c = await community(env, id);
  if (!canManage(user, c)) throw new ApiError(403, "Only the group's owner can see members' credit.");
  const [{ results: members }, { results: lines }] = await Promise.all([
    env.DB.prepare(
      `SELECT m.user_id, m.role, u.display_name FROM community_members m JOIN users u ON u.id = m.user_id
        WHERE m.community_id = ? ORDER BY u.display_name LIMIT 1000`,
    ).bind(c.id).all(),
    env.DB.prepare(
      `SELECT l.*, c.name AS community_name, u.display_name AS member_name FROM credit_lines l
         JOIN communities c ON c.id = l.community_id JOIN users u ON u.id = l.member_id WHERE l.community_id = ?`,
    ).bind(c.id).all(),
  ]);
  const summaries = await Promise.all(lines.map(async (l) => ({ ...(await lineSummary(env, l)), entries: await entriesOf(env, l.id, 10) })));
  return {
    community: { id: c.id, name: c.name },
    members: members.map((m) => ({
      userId: m.user_id,
      name: m.display_name || "Member",
      role: m.role,
      lines: summaries.filter((s) => s.memberId === m.user_id),
    })),
  };
}

/** Owner: give a member credit (creates their credit in that currency on first use). */
export async function grantCredit(env, user, body = {}, now = Date.now()) {
  const c = await community(env, body.communityId);
  if (!canManage(user, c)) throw new ApiError(403, "Only the group's owner can give credit.");
  const memberId = String(body.memberId ?? "");
  if (!UUID.test(memberId)) throw new ApiError(400, "Choose a member.");
  if (!(await isMember(env, c.id, memberId))) throw new ApiError(400, "That person isn't a member of this group.");
  const currency = currencyOf(body.currency);
  const cents = minor(body.amount);
  let line = await env.DB.prepare("SELECT * FROM credit_lines WHERE community_id = ? AND member_id = ? AND currency = ?").bind(c.id, memberId, currency).first();
  if (!line) {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO credit_lines (id, community_id, member_id, currency, status, created_by, created_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
    ).bind(id, c.id, memberId, currency, user.id, now).run();
    line = await env.DB.prepare("SELECT * FROM credit_lines WHERE community_id = ? AND member_id = ? AND currency = ?").bind(c.id, memberId, currency).first();
  }
  await env.DB.prepare(
    "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, created_at) VALUES (?, ?, 'grant', ?, NULL, ?, ?, ?)",
  ).bind(crypto.randomUUID(), line.id, cents, note(body.note), user.id, now).run();
  const balance = await balanceOf(env, line.id);
  notifyLater(env, memberId, {
    title: c.name,
    body: `You received ${money(cents, currency)} credit. Available: ${money(balance, currency)}`,
    tag: `credit-${line.id}`,
    url: "/?page=portal",
  });
  return { lineId: line.id, available: balance / 100 };
}

/** Owner: the member paid back (or settled) part of what they delivered. */
export async function recordRepayment(env, user, body = {}, now = Date.now()) {
  const line = await lineWithCommunity(env, body.lineId);
  if (!canManage(user, { owner_id: line.owner_id })) throw new ApiError(403, "Only the group's owner can record repayments.");
  const cents = minor(body.amount);
  await env.DB.prepare(
    "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, created_at) VALUES (?, ?, 'repayment', ?, NULL, ?, ?, ?)",
  ).bind(crypto.randomUUID(), line.id, cents, note(body.note), user.id, now).run();
  const balance = await balanceOf(env, line.id);
  notifyLater(env, line.member_id, {
    title: line.community_name,
    body: `Repayment of ${money(cents, line.currency)} recorded. Available: ${money(balance, line.currency)}`,
    tag: `credit-${line.id}`,
    url: "/?page=portal",
  });
  return { lineId: line.id, available: balance / 100 };
}

/**
 * Member: deliver a transaction from their credit. Written only if the
 * balance covers it (one statement, so it can't race); one deduction per
 * transaction, so retries are harmless.
 */
export async function deliverFromCredit(env, user, body = {}, now = Date.now()) {
  const line = await lineWithCommunity(env, body.lineId);
  if (line.member_id !== user.id) throw new ApiError(403, "This isn't your credit.");
  if (line.status !== "active" || line.community_status !== "active") throw new ApiError(409, "This credit is closed.");
  if (!(await isMember(env, line.community_id, user.id))) throw new ApiError(403, `You're no longer a member of ${line.community_name}.`);
  const reference = String(body.reference ?? "").trim();
  if (!REFERENCE.test(reference)) throw new ApiError(400, "This transaction reference can't be used.");
  if (body.currency && currencyOf(body.currency) !== line.currency)
    throw new ApiError(400, `This credit is in ${line.currency}; the transaction is in ${currencyOf(body.currency)}.`);
  const cents = minor(body.amount);

  const previous = await env.DB.prepare("SELECT * FROM credit_entries WHERE line_id = ? AND reference = ? AND kind = 'delivery'").bind(line.id, reference).first();
  if (previous) return { lineId: line.id, duplicate: true, deducted: -previous.amount_minor / 100, available: (await balanceOf(env, line.id)) / 100 };

  let changes = 0;
  try {
    const result = await env.DB.prepare(
      `INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, created_at)
       SELECT ?, ?, 'delivery', ?, ?, ?, ?, ?
        WHERE (SELECT COALESCE(SUM(amount_minor), 0) FROM credit_entries WHERE line_id = ?) >= ?`,
    ).bind(crypto.randomUUID(), line.id, -cents, reference, note(body.note), user.id, now, line.id, cents).run();
    changes = result.meta?.changes ?? 0;
  } catch (error) {
    if (/UNIQUE|constraint/i.test(error.message)) return { lineId: line.id, duplicate: true, available: (await balanceOf(env, line.id)) / 100 };
    throw error;
  }
  const balance = await balanceOf(env, line.id);
  if (!changes) throw new ApiError(409, `Not enough credit: ${money(balance, line.currency)} available, ${money(cents, line.currency)} needed.`);
  if (line.created_by && line.created_by !== user.id)
    notifyLater(env, line.created_by, {
      title: line.community_name,
      body: `${user.display_name || "A member"} delivered ${money(cents, line.currency)} (${reference}). Credit left: ${money(balance, line.currency)}`,
      tag: `credit-${line.id}`,
      url: "/?page=portal",
    });
  return { lineId: line.id, deducted: cents / 100, available: balance / 100 };
}

/** Member or owner: undo a delivery (cancelled or entered by mistake). Puts the amount back, once. */
export async function reverseDelivery(env, user, body = {}, now = Date.now()) {
  const line = await lineWithCommunity(env, body.lineId);
  if (line.member_id !== user.id && !canManage(user, { owner_id: line.owner_id })) throw new ApiError(403, "This isn't your credit.");
  const reference = String(body.reference ?? "").trim();
  const delivery = await env.DB.prepare("SELECT * FROM credit_entries WHERE line_id = ? AND reference = ? AND kind = 'delivery'").bind(line.id, reference).first();
  if (!delivery) throw new ApiError(404, "No delivery from this credit for that transaction.");
  try {
    await env.DB.prepare(
      "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, created_at) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), line.id, -delivery.amount_minor, reference, note(body.note) || "Delivery undone", user.id, now).run();
  } catch (error) {
    if (/UNIQUE|constraint/i.test(error.message)) throw new ApiError(409, "This delivery was already undone.");
    throw error;
  }
  return { lineId: line.id, available: (await balanceOf(env, line.id)) / 100 };
}
