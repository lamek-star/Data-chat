// Community credit (migrations/0012, 0013).
//
// How it works: a member (the sender) asks another member to pay cash to
// someone. The one who delivers pays with their own money, so the sender now
// owes them. The group's owner (or a DataChat admin) sets each sender's credit
// limit: how much they may owe in total. Each delivery uses up the sender's
// limit and is recorded as owed to the person who delivered; repaying them
// restores it.
//
// The balance is never stored: available credit is the sum of an append-only
// list of entries in whole cents (+ limit given, - delivered, + repaid,
// + delivery undone), and "owed to X" is the sum of the entries naming X as
// creditor. A delivery is written only if the sender's available credit
// covers it, in one SQL statement, so two deliveries at once can't overspend
// it, and one transaction is charged only once.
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
const money = (cents, currency) => `${currency} ${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

async function community(env, id) {
  if (!ID.test(String(id ?? ""))) throw new ApiError(400, "Unknown community.");
  const row = await env.DB.prepare("SELECT * FROM communities WHERE id = ? AND status = 'active'").bind(id).first();
  if (!row) throw new ApiError(404, "Community not found.");
  return row;
}
/** The group's owner manages limits; DataChat admins can for any community. */
const canManage = (user, ownerId) => ownerId === user.id || user.role === "admin";
async function isMember(env, communityId, userId) {
  return Boolean(await env.DB.prepare("SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?").bind(communityId, userId).first());
}
async function availableOf(env, lineId) {
  const row = await env.DB.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS b FROM credit_entries WHERE line_id = ?").bind(lineId).first();
  return Number(row?.b) || 0;
}
async function owedTo(env, lineId, creditorId) {
  const row = await env.DB.prepare("SELECT COALESCE(-SUM(amount_minor), 0) AS o FROM credit_entries WHERE line_id = ? AND creditor_id = ?").bind(lineId, creditorId).first();
  return Number(row?.o) || 0;
}
async function lineFull(env, lineId) {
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
  creditor: e.creditor_name || "",
  creditorId: e.creditor_id || null,
  createdAt: e.created_at,
});
async function entriesOf(env, lineId, { limit = 50, creditorId } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT e.*, u.display_name AS by_name, k.display_name AS creditor_name FROM credit_entries e
       LEFT JOIN users u ON u.id = e.created_by LEFT JOIN users k ON k.id = e.creditor_id
      WHERE e.line_id = ?1 ${creditorId ? "AND e.creditor_id = ?3" : ""} ORDER BY e.created_at DESC, e.rowid DESC LIMIT ?2`,
  ).bind(lineId, limit, ...(creditorId ? [creditorId] : [])).all();
  return results.map(entryRow);
}
/** Limit, available, owed in total, and owed to each creditor. */
async function lineSummary(env, l) {
  const [{ results: t }, { results: debts }] = await Promise.all([
    env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN kind = 'grant' THEN amount_minor END), 0) AS lim, COALESCE(SUM(amount_minor), 0) AS avail
         FROM credit_entries WHERE line_id = ?`,
    ).bind(l.id).all(),
    env.DB.prepare(
      `SELECT e.creditor_id, k.display_name AS name, -SUM(e.amount_minor) AS owed FROM credit_entries e
         LEFT JOIN users k ON k.id = e.creditor_id
        WHERE e.line_id = ? AND e.creditor_id IS NOT NULL AND e.creditor_id <> ? GROUP BY e.creditor_id HAVING owed > 0 ORDER BY owed DESC`,
    ).bind(l.id, l.member_id).all(),
  ]);
  const limit = Number(t[0]?.lim) || 0;
  const available = Number(t[0]?.avail) || 0;
  return {
    id: l.id,
    communityId: l.community_id,
    communityName: l.community_name,
    memberId: l.member_id,
    memberName: l.member_name,
    currency: l.currency,
    status: l.status,
    limit: limit / 100,
    available: available / 100,
    owed: (limit - available) / 100,
    owedTo: debts.map((d) => ({ userId: d.creditor_id, name: d.name || "Member", amount: Number(d.owed) / 100 })),
  };
}
const LINE_SELECT = `SELECT l.*, c.name AS community_name, u.display_name AS member_name FROM credit_lines l
  JOIN communities c ON c.id = l.community_id JOIN users u ON u.id = l.member_id`;

/**
 * Your credit, both ways:
 *  - lines: your limit in each group, what you owe and to whom;
 *  - receivables: what other members owe you for deliveries you made.
 */
export async function myCredit(env, user) {
  const { results: mine } = await env.DB.prepare(`${LINE_SELECT} WHERE l.member_id = ? AND c.status = 'active' ORDER BY l.created_at`).bind(user.id).all();
  const lines = await Promise.all(mine.map(async (l) => ({ ...(await lineSummary(env, l)), entries: await entriesOf(env, l.id) })));
  const { results: owing } = await env.DB.prepare(
    `${LINE_SELECT} WHERE c.status = 'active' AND l.member_id <> ?1 AND l.id IN (SELECT line_id FROM credit_entries WHERE creditor_id = ?1)`,
  ).bind(user.id).all();
  const receivables = [];
  for (const l of owing) {
    const owed = await owedTo(env, l.id, user.id);
    const entries = await entriesOf(env, l.id, { creditorId: user.id });
    receivables.push({ lineId: l.id, communityId: l.community_id, communityName: l.community_name, memberId: l.member_id, memberName: l.member_name, currency: l.currency, owed: owed / 100, entries });
  }
  receivables.sort((a, b) => b.owed - a.owed);
  return { lines, receivables };
}

/** Senders you can deliver for: other members of your groups who have credit in this currency. */
export async function creditSenders(env, user, { currency } = {}) {
  const code = currencyOf(currency);
  const { results } = await env.DB.prepare(
    `${LINE_SELECT}
      WHERE l.currency = ? AND l.status = 'active' AND c.status = 'active' AND l.member_id <> ?
        AND EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = l.community_id AND m.user_id = ?)
        AND EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = l.community_id AND m.user_id = l.member_id)
      ORDER BY u.display_name`,
  ).bind(code, user.id, user.id).all();
  return Promise.all(
    results.map(async (l) => ({ lineId: l.id, memberId: l.member_id, memberName: l.member_name, communityName: l.community_name, currency: l.currency, available: (await availableOf(env, l.id)) / 100 })),
  );
}

/** The owner's view and report: every member, their limit, what they owe, and to whom. */
export async function communityCredit(env, user, { id } = {}) {
  const c = await community(env, id);
  if (!canManage(user, c.owner_id)) throw new ApiError(403, "Only the group's owner can see members' credit.");
  const [{ results: members }, { results: lines }] = await Promise.all([
    env.DB.prepare(
      `SELECT m.user_id, m.role, u.display_name FROM community_members m JOIN users u ON u.id = m.user_id
        WHERE m.community_id = ? ORDER BY u.display_name LIMIT 1000`,
    ).bind(c.id).all(),
    env.DB.prepare(`${LINE_SELECT} WHERE l.community_id = ?`).bind(c.id).all(),
  ]);
  const summaries = await Promise.all(lines.map(async (l) => ({ ...(await lineSummary(env, l)), entries: await entriesOf(env, l.id, { limit: 20 }) })));
  const totals = {};
  for (const s of summaries) {
    totals[s.currency] ||= { currency: s.currency, limit: 0, owed: 0, available: 0 };
    totals[s.currency].limit += s.limit;
    totals[s.currency].owed += s.owed;
    totals[s.currency].available += s.available;
  }
  return {
    community: { id: c.id, name: c.name },
    members: members.map((m) => ({ userId: m.user_id, name: m.display_name || "Member", role: m.role, lines: summaries.filter((s) => s.memberId === m.user_id) })),
    totals: Object.values(totals),
  };
}

/** Owner: set how much more a member may owe (raises their limit). */
export async function grantCredit(env, user, body = {}, now = Date.now()) {
  const c = await community(env, body.communityId);
  if (!canManage(user, c.owner_id)) throw new ApiError(403, "Only the group's owner can give credit.");
  const memberId = String(body.memberId ?? "");
  if (!UUID.test(memberId)) throw new ApiError(400, "Choose a member.");
  if (!(await isMember(env, c.id, memberId))) throw new ApiError(400, "That person isn't a member of this group.");
  const currency = currencyOf(body.currency);
  const cents = minor(body.amount);
  let line = await env.DB.prepare("SELECT * FROM credit_lines WHERE community_id = ? AND member_id = ? AND currency = ?").bind(c.id, memberId, currency).first();
  if (!line) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO credit_lines (id, community_id, member_id, currency, status, created_by, created_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
    ).bind(crypto.randomUUID(), c.id, memberId, currency, user.id, now).run();
    line = await env.DB.prepare("SELECT * FROM credit_lines WHERE community_id = ? AND member_id = ? AND currency = ?").bind(c.id, memberId, currency).first();
  }
  await env.DB.prepare(
    "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, created_at) VALUES (?, ?, 'grant', ?, NULL, ?, ?, ?)",
  ).bind(crypto.randomUUID(), line.id, cents, note(body.note), user.id, now).run();
  const available = await availableOf(env, line.id);
  notifyLater(env, memberId, {
    title: c.name,
    body: `Your credit limit went up by ${money(cents, currency)}. Available: ${money(available, currency)}`,
    tag: `credit-${line.id}`,
    url: "/?page=portal",
  });
  return { lineId: line.id, available: available / 100 };
}

/**
 * You delivered cash for a sender with your own money: charge it to their
 * credit, owed to you. Written only if their available credit covers it (one
 * statement, so it can't race); one charge per transaction.
 */
export async function deliverFromCredit(env, user, body = {}, now = Date.now()) {
  const line = await lineFull(env, body.lineId);
  if (line.member_id === user.id) throw new ApiError(400, "You can't deliver on your own credit. Choose the person who asked you to deliver.");
  if (line.status !== "active" || line.community_status !== "active") throw new ApiError(409, "This credit is closed.");
  if (!(await isMember(env, line.community_id, user.id))) throw new ApiError(403, `Only members of ${line.community_name} can deliver on its credit.`);
  if (!(await isMember(env, line.community_id, line.member_id))) throw new ApiError(409, `${line.member_name} is no longer in ${line.community_name}.`);
  const reference = String(body.reference ?? "").trim();
  if (!REFERENCE.test(reference)) throw new ApiError(400, "This transaction reference can't be used.");
  if (body.currency && currencyOf(body.currency) !== line.currency)
    throw new ApiError(400, `${line.member_name}'s credit is in ${line.currency}; the transaction is in ${currencyOf(body.currency)}.`);
  const cents = minor(body.amount);

  const previous = await env.DB.prepare("SELECT * FROM credit_entries WHERE line_id = ? AND reference = ? AND kind = 'delivery'").bind(line.id, reference).first();
  if (previous) return { lineId: line.id, duplicate: true, available: (await availableOf(env, line.id)) / 100 };

  let changes = 0;
  try {
    const result = await env.DB.prepare(
      `INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, creditor_id, created_at)
       SELECT ?, ?, 'delivery', ?, ?, ?, ?, ?, ?
        WHERE (SELECT COALESCE(SUM(amount_minor), 0) FROM credit_entries WHERE line_id = ?) >= ?`,
    ).bind(crypto.randomUUID(), line.id, -cents, reference, note(body.note), user.id, user.id, now, line.id, cents).run();
    changes = result.meta?.changes ?? 0;
  } catch (error) {
    if (/UNIQUE|constraint/i.test(error.message)) return { lineId: line.id, duplicate: true, available: (await availableOf(env, line.id)) / 100 };
    throw error;
  }
  const available = await availableOf(env, line.id);
  if (!changes)
    throw new ApiError(409, `Not enough credit: ${line.member_name} has ${money(available, line.currency)} available, ${money(cents, line.currency)} needed.`);
  const owed = await owedTo(env, line.id, user.id);
  notifyLater(env, line.member_id, {
    title: line.community_name,
    body: `${user.display_name || "A member"} delivered ${money(cents, line.currency)} for you (${reference}). You owe them ${money(owed, line.currency)}.`,
    tag: `credit-${line.id}`,
    url: "/?page=portal",
  });
  return { lineId: line.id, deducted: cents / 100, available: available / 100, owedToYou: owed / 100, senderName: line.member_name };
}

/**
 * The sender paid back the person who delivered for them. Recorded by that
 * person (who was owed), or by the owner naming them. Never more than owed.
 */
export async function recordRepayment(env, user, body = {}, now = Date.now()) {
  const line = await lineFull(env, body.lineId);
  const creditorId = body.creditorId ? String(body.creditorId) : user.id;
  if (!UUID.test(creditorId)) throw new ApiError(400, "Unknown member.");
  if (creditorId !== user.id && !canManage(user, line.owner_id)) throw new ApiError(403, "Only the person who was owed, or the group's owner, can record this repayment.");
  const cents = minor(body.amount);
  const owed = await owedTo(env, line.id, creditorId);
  if (owed <= 0) throw new ApiError(409, `${line.member_name} doesn't owe this person anything here.`);
  if (cents > owed) throw new ApiError(409, `That's more than ${line.member_name} owes: ${money(owed, line.currency)}.`);
  await env.DB.prepare(
    "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, creditor_id, created_at) VALUES (?, ?, 'repayment', ?, NULL, ?, ?, ?, ?)",
  ).bind(crypto.randomUUID(), line.id, cents, note(body.note), user.id, creditorId, now).run();
  const left = owed - cents;
  notifyLater(env, line.member_id, {
    title: line.community_name,
    body: `Repayment of ${money(cents, line.currency)} recorded. ${left > 0 ? `Still owed: ${money(left, line.currency)}` : "All settled."}`,
    tag: `credit-${line.id}`,
    url: "/?page=portal",
  });
  return { lineId: line.id, owed: left / 100, available: (await availableOf(env, line.id)) / 100 };
}

/** Undo a delivery (cancelled or a mistake): only the one who delivered, or the owner. Once. */
export async function reverseDelivery(env, user, body = {}, now = Date.now()) {
  const line = await lineFull(env, body.lineId);
  const reference = String(body.reference ?? "").trim();
  const delivery = await env.DB.prepare("SELECT * FROM credit_entries WHERE line_id = ? AND reference = ? AND kind = 'delivery'").bind(line.id, reference).first();
  if (!delivery) throw new ApiError(404, "No delivery on this credit for that transaction.");
  if (delivery.creditor_id !== user.id && !canManage(user, line.owner_id)) throw new ApiError(403, "Only the person who delivered, or the group's owner, can undo it.");
  try {
    await env.DB.prepare(
      "INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, note, created_by, creditor_id, created_at) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), line.id, -delivery.amount_minor, reference, note(body.note) || "Delivery undone", user.id, delivery.creditor_id, now).run();
  } catch (error) {
    if (/UNIQUE|constraint/i.test(error.message)) throw new ApiError(409, "This delivery was already undone.");
    throw error;
  }
  return { lineId: line.id, available: (await availableOf(env, line.id)) / 100 };
}

// ------------------------------------------------------------ exports --

const ENTRY_EXPORT = `SELECT e.id, e.kind, e.amount_minor, e.reference, e.note, e.created_at, e.creditor_id, e.line_id,
    l.currency, l.member_id, c.name AS community_name, m.display_name AS member_name,
    u.display_name AS by_name, k.display_name AS creditor_name
  FROM credit_entries e
  JOIN credit_lines l ON l.id = e.line_id
  JOIN communities c ON c.id = l.community_id
  JOIN users m ON m.id = l.member_id
  LEFT JOIN users u ON u.id = e.created_by
  LEFT JOIN users k ON k.id = e.creditor_id`;

/** Every entry as a plain row, oldest first; deliveries later undone are marked. */
function exportRows(results) {
  const undone = new Set(results.filter((r) => r.kind === "reversal").map((r) => `${r.line_id}|${r.reference}`));
  return results.map((r) => ({
    date: r.created_at,
    community: r.community_name,
    currency: r.currency,
    kind: r.kind,
    sender: r.member_name || "Member",
    senderId: r.member_id,
    deliveredBy: r.kind === "grant" ? "" : r.creditor_name || "",
    creditorId: r.creditor_id || null,
    recordedBy: r.by_name || "",
    reference: r.reference || "",
    amount: r.amount_minor / 100,
    note: r.note || "",
    undone: r.kind === "delivery" && undone.has(`${r.line_id}|${r.reference}`),
  }));
}

/** Owner (or admin): every credit entry in the community, for the full report and the deliveries list. */
export async function communityCreditEntries(env, user, { id } = {}) {
  const c = await community(env, id);
  if (!canManage(user, c.owner_id)) throw new ApiError(403, "Only the group's owner can export its credit.");
  const { results } = await env.DB.prepare(`${ENTRY_EXPORT} WHERE l.community_id = ? ORDER BY e.created_at ASC, e.rowid ASC LIMIT 20000`).bind(c.id).all();
  return { community: { id: c.id, name: c.name }, entries: exportRows(results) };
}

/** A member's own export: deliveries made for them (they owe) and by them (owed to them). */
export async function myCreditEntries(env, user) {
  const { results } = await env.DB.prepare(
    `${ENTRY_EXPORT} WHERE c.status = 'active' AND (l.member_id = ?1 OR (e.creditor_id = ?1 AND l.member_id <> ?1))
      ORDER BY e.created_at ASC, e.rowid ASC LIMIT 20000`,
  ).bind(user.id).all();
  return exportRows(results).map((r) => ({ ...r, side: r.senderId === user.id ? "for me" : "by me" }));
}
