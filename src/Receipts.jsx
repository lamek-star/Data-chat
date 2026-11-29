/**
 * Receipt confirmations: the receiver confirms a payment arrived without ever
 * seeing the sender's transaction record. They see only the reference and
 * the amount (shared/receipts.js stores nothing else). Their answer comes
 * back to the sender's app, which updates its own record.
 */
import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleHelp, Clock3, ShieldCheck, XCircle } from "lucide-react";
import { cancelReceipt, listReceipts, requestReceipt, respondReceipt } from "./cloud/cloudClient";

export const RECEIPTS_CHANGED = "datachat:receipts-changed";
const changed = () => window.dispatchEvent(new CustomEvent(RECEIPTS_CHANGED));
const money = (amount, currency) =>
  `${currency} ${Number(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

// One request per box shared by every card on screen, refreshed after changes.
const cache = { inbox: null, sent: null };
function loadBox(box) {
  cache[box] ||= listReceipts(box).catch((error) => {
    cache[box] = null;
    throw error;
  });
  return cache[box];
}
if (typeof window !== "undefined")
  window.addEventListener(RECEIPTS_CHANGED, () => {
    cache.inbox = null;
    cache.sent = null;
  });

// ------------------------------------------------- sender: ask to confirm --

/** In the record's share window: ask a DataChat contact to confirm receipt. */
export function ReceiptRequestSection({ record, contacts, setToast }) {
  const cloudContacts = contacts.filter((c) => c.remoteUserId && !c.blocked);
  const guess = cloudContacts.find((c) => c.name && record.receiver && c.name.toLowerCase() === String(record.receiver).toLowerCase());
  const [contactId, setContactId] = useState(guess?.id || cloudContacts[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const contact = cloudContacts.find((c) => c.id === contactId);
  if (!cloudContacts.length)
    return (
      <div className="receipt-ask">
        <p className="muted">
          <ShieldCheck size={14} /> To get a receipt confirmation, add the receiver as a DataChat contact first.
        </p>
      </div>
    );
  const ask = async () => {
    if (!contact) return;
    setBusy(true);
    try {
      await requestReceipt({ recipientId: contact.remoteUserId, reference: record.id, amount: record.amount, currency: record.currency || "USD" });
      setSentTo(contact.name);
      changed();
      setToast(`Asked ${contact.name} to confirm ${record.id}`);
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="receipt-ask">
      <div className="premium-note">
        <CheckCircle2 size={18} />
        <div>
          <b>Ask the receiver to confirm</b>
          <small>
            They see only <b>{record.id}</b> and <b>{money(record.amount, record.currency || "USD")}</b>. Not the names, phones,
            account, rate or security key. When they confirm, this record is marked received.
          </small>
        </div>
      </div>
      {sentTo ? (
        <p className="receipt-sent">
          <Clock3 size={15} /> Waiting for {sentTo} to confirm. You'll get a notification.
        </p>
      ) : (
        <div className="contact-send">
          <select aria-label="Receiver to confirm" value={contactId} onChange={(e) => setContactId(e.target.value)}>
            {cloudContacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button className="primary" onClick={ask} disabled={busy || !contact}>
            <CheckCircle2 size={16} />
            {busy ? "Sending…" : "Ask to confirm"}
          </button>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------- chat: the question --

const STATUS = {
  pending: { icon: Clock3, label: "Waiting for an answer" },
  received: { icon: CheckCircle2, label: "Confirmed received" },
  not_received: { icon: XCircle, label: "Not received" },
  cancelled: { icon: CircleHelp, label: "Withdrawn by the sender" },
};

/** The question in the chat. The receiver answers here; the sender sees the status. */
export function ReceiptChatCard({ message, contactName, setToast }) {
  const request = message.receiptRequest;
  const mine = message.sender === "me";
  const [item, setItem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () =>
      loadBox(mine ? "sent" : "inbox")
        .then((list) => alive && setItem(list.find((x) => x.id === request.id) || null))
        .catch(() => {});
    load();
    window.addEventListener(RECEIPTS_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(RECEIPTS_CHANGED, load);
    };
  }, [request.id, mine]);
  const status = item?.status || "pending";
  const S = STATUS[status] || STATUS.pending;
  const answer = async (received) => {
    setBusy(true);
    try {
      await respondReceipt(request.id, received, received ? "" : note);
      setItem((x) => ({ ...(x || {}), status: received ? "received" : "not_received" }));
      setNoting(false);
      changed();
      setToast(received ? "Thanks. The sender has been told it arrived." : "The sender has been told it didn't arrive.");
    } catch (error) {
      setToast(error.message);
      changed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`receipt-card ${mine ? "me" : "them"} ${status}`}>
      <span className="receipt-kicker">{mine ? `Receipt check sent to ${contactName}` : "Please confirm a payment"}</span>
      <b className="receipt-amount">{money(request.amount, request.currency)}</b>
      <span className="receipt-ref">Reference {request.reference}</span>
      <span className={`receipt-status ${status}`}>
        <S.icon size={15} /> {S.label}
        {item?.note ? ` · "${item.note}"` : ""}
      </span>
      {!mine && status === "pending" && (
        <>
          {noting && (
            <input
              className="receipt-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional: what happened? (e.g. only part arrived)"
              aria-label="Note for the sender"
            />
          )}
          <div className="receipt-actions">
            <button className="primary" disabled={busy} onClick={() => answer(true)}>
              <CheckCircle2 size={16} /> I received it
            </button>
            <button className="secondary" disabled={busy} onClick={() => (noting ? answer(false) : setNoting(true))}>
              <XCircle size={16} /> {noting ? "Send: not received" : "Not received"}
            </button>
          </div>
        </>
      )}
      {mine && status === "pending" && item && (
        <button
          className="link-button"
          onClick={() =>
            cancelReceipt(request.id)
              .then(() => (changed(), setToast("Request withdrawn")))
              .catch((e) => setToast(e.message))
          }
        >
          Withdraw request
        </button>
      )}
      <small>{message.time}</small>
    </div>
  );
}

// ------------------------------------------- sender: update own records --

/** Field changes for a record from the latest answer about it (or null). */
export function receiptChanges(record, answer) {
  if (!answer) return null;
  const next = {};
  if (answer.status === "received") {
    Object.assign(next, {
      status: "Completed",
      tag: "Received",
      receiptStatus: "received",
      receivedBy: answer.recipientName,
      receivedAt: answer.respondedAt ? new Date(answer.respondedAt).toISOString() : record.receivedAt,
      receiptNote: answer.note || "",
    });
  } else if (answer.status === "not_received") {
    Object.assign(next, { tag: "Not received", receiptStatus: "not_received", receiptNote: answer.note || "", receivedBy: answer.recipientName });
  } else if (answer.status === "pending") {
    Object.assign(next, { receiptStatus: "pending", receivedBy: answer.recipientName });
  } else return null;
  return Object.keys(next).some((k) => record[k] !== next[k]) ? next : null;
}

/**
 * Keeps the sender's records in step with the receivers' answers: on start,
 * when the app comes back to the front, every minute while open, and right
 * after any change. Only the record owner's own data is touched.
 */
export function useReceiptSync({ enabled, userId, save, records }) {
  // Latest save/records without restarting the timer on every render.
  const live = useRef({ save, records });
  live.current = { save, records };
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let stopped = false;
    const run = async () => {
      if (document.visibilityState === "hidden") return;
      let answers;
      try {
        cache.sent = null;
        answers = await loadBox("sent");
      } catch {
        return; // offline: try again later
      }
      if (stopped) return;
      // Newest answer per transaction; a withdrawn request doesn't count.
      const latest = new Map();
      for (const a of answers) if (a.status !== "cancelled" && !latest.has(a.reference)) latest.set(a.reference, a);
      if (!latest.size) return;
      // Nothing new: no save, so no needless upload.
      const mineToUpdate = live.current.records.some((r) => r.owner === userId && receiptChanges(r, latest.get(r.id)));
      if (!mineToUpdate) return;
      live.current.save((d) => {
        let touched = false;
        const records = d.records.map((r) => {
          if (r.owner !== userId) return r;
          const changes = receiptChanges(r, latest.get(r.id));
          if (!changes) return r;
          touched = true;
          return { ...r, ...changes };
        });
        return touched ? { ...d, records } : d;
      });
    };
    run();
    const timer = setInterval(run, 60_000);
    document.addEventListener("visibilitychange", run);
    window.addEventListener(RECEIPTS_CHANGED, run);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener(RECEIPTS_CHANGED, run);
    };
  }, [enabled, userId]);
}
