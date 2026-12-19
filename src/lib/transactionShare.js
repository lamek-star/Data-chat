/**
 * A transaction as it travels in a chat message: the card's data, its plain
 * text, and the automatic update sent once the receiver is confirmed.
 * Pure functions, so tests/unit/transactionShare.test.js can check them.
 */

const today = () => new Date().toISOString().slice(0, 10);

/** The card data for a record. */
export const transactionPayload = (record) => ({
  version: 1,
  type: "datachat-transaction-record",
  reference: record.id,
  sender: record.sender,
  senderPhone: record.senderPhone || "",
  receiver: record.receiver,
  receiverPhone: record.receiverPhone || "",
  from: record.from,
  to: record.to,
  amount: Number(record.amount) || 0,
  currency: record.currency || "USD",
  rate: Number(record.rate) || 1,
  account: record.account || "",
  category: record.category || "Remittance",
  date: record.date || today(),
  status: record.status || "Pending",
  handoffStatus: record.handoffStatus || "",
  handoffAt: record.handoffAt || "",
  securityKey: record.key || "",
  note: record.remark || "",
});

/** The same data as plain text, for copying or another app. */
export const transactionText = (data) =>
  [
    "DATACHAT TRANSACTION RECORD",
    `Reference: ${data.reference}`,
    `Sender: ${data.sender} (${data.senderPhone || "No phone"})`,
    `Receiver: ${data.receiver} (${data.receiverPhone || "No phone"})`,
    `Route: ${data.from} to ${data.to}`,
    `Amount: ${data.amount} ${data.currency}`,
    `Rate: ${data.rate}`,
    `Date: ${data.date}`,
    `Status: ${data.status}${data.handoffStatus ? ` (${data.handoffStatus})` : ""}`,
    ...(data.securityKey !== undefined ? [`Security key: ${data.securityKey || "Not generated"}`] : []),
    `Note: ${data.note || "None"}`,
  ].join("\n");

/**
 * The automatic "receiver confirmed" update: the record's latest data
 * without its security key. It is sent without anyone pressing Send, so it
 * must not spread the secret; the claim code is never part of a payload.
 */
export function updatePayload(record) {
  const { securityKey: _secret, ...data } = transactionPayload(record);
  return { ...data, update: true };
}

/**
 * For each transfer reference in a chat, the newest message carrying it.
 * Older cards for the same transfer show this one's status, so nobody acts
 * on a stale "Pending". Messages are in the order they arrived.
 */
export function latestTransactionMessages(messages) {
  const latest = new Map();
  for (const m of messages || []) {
    const ref = m?.transaction?.reference;
    if (ref) latest.set(ref, m);
  }
  return latest;
}
