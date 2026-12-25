/**
 * Receipt confirmations: the receiver confirms a payment arrived without ever
 * seeing the sender's transaction record. They see only the reference and
 * the amount (shared/receipts.js stores nothing else). Their answer comes
 * back to the sender's app, which updates its own record.
 */
import { useBack } from "./backStack";
import { Select } from "./ui/Select";
import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleHelp, Clock3, QrCode, ScanLine, ShieldCheck, WifiOff, XCircle } from "lucide-react";
import QRCode from "qrcode";
import {
  cancelReceipt,
  listReceipts,
  registerReceiptKey,
  requestReceipt,
  respondReceipt,
  uploadOfflineReceipt,
} from "./cloud/cloudClient";
import { answerMessage, decodeCode, encodeCode, signatureToB64 } from "../shared/receiptProof.js";
import { getDeviceKey, signWithDeviceKey } from "./lib/deviceKey";
import { QrScanner } from "./ui/QrScanner";

import { tx } from "./i18n/index.js";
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
          <ShieldCheck size={14} /> {tx("To get a receipt confirmation, add the receiver as a DataChat contact first.")}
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
      setToast(tx("Asked {0} to confirm {1}", contact.name, record.id));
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
          <b>{tx("Ask the receiver to confirm")}</b>
          <small>
           {tx("They see only")} <b>{record.id}</b> {tx("and")} <b>{money(record.amount, record.currency || "USD")}</b>{tx(". Not the names, phones, account, rate or security key. When they confirm, this record is marked received.")}
          </small>
        </div>
      </div>
      {sentTo ? (
        <p className="receipt-sent">
          <Clock3 size={15} /> {tx("Waiting for")} {sentTo} {tx("to confirm. You'll get a notification.")}
        </p>
      ) : (
        <div className="contact-send">
          <Select aria-label={tx("Receiver to confirm")} value={contactId} onChange={(e) => setContactId(e.target.value)}>
            {cloudContacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <button className="primary" onClick={ask} disabled={busy || !contact}>
            <CheckCircle2 size={16} />
            {busy ? tx("Sending…") : tx("Ask to confirm")}
          </button>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------- chat: the question --

const STATUS = {
  pending: { icon: Clock3, label: tx("Waiting for an answer") },
  received: { icon: CheckCircle2, label: tx("Confirmed received") },
  not_received: { icon: XCircle, label: tx("Not received") },
  cancelled: { icon: CircleHelp, label: tx("Withdrawn by the sender") },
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
      setToast(received ? tx("Thanks. The sender has been told it arrived.") : tx("The sender has been told it didn't arrive."));
    } catch (error) {
      setToast(error.message);
      changed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`receipt-card ${mine ? "me" : "them"} ${status}`}>
      <span className="receipt-kicker">{mine ? tx("Receipt check sent to {0}", contactName) : tx("Please confirm a payment")}</span>
      <b className="receipt-amount">{money(request.amount, request.currency)}</b>
      <span className="receipt-ref">{tx("Reference")} {request.reference}</span>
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
              placeholder={tx("Optional: what happened? (e.g. only part arrived)")}
              aria-label={tx("Note for the sender")}
            />
          )}
          <div className="receipt-actions">
            <button className="primary" disabled={busy} onClick={() => answer(true)}>
              <CheckCircle2 size={16} /> {tx("I received it")}
            </button>
            <button className="secondary" disabled={busy} onClick={() => (noting ? answer(false) : setNoting(true))}>
              <XCircle size={16} /> {noting ? tx("Send: not received") : tx("Not received")}
            </button>
          </div>
        </>
      )}
      {mine && status === "pending" && item && (
        <button
          className="link-button"
          onClick={() =>
            cancelReceipt(request.id)
              .then(() => (changed(), setToast(tx("Request withdrawn"))))
              .catch((e) => setToast(e.message))
          }
        >
         {tx("Withdraw request")}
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

// ===================================== in person, with no internet ======
// Sender shows a question QR (DCR1) -> receiver scans, answers, and shows an
// answer QR (DCR2) signed on their phone -> sender scans it: the record is
// marked received at once. Back online, the signed answer is uploaded and
// checked by the server (shared/receiptOffline.js).

const randomNonce = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
function QrImage({ text, label }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, { width: 320, margin: 2, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(""));
  }, [text]);
  return src ? <img className="receipt-qr" src={src} alt={label} /> : <div className="receipt-qr" aria-busy="true" />;
}

/** In the record's share window: confirm face to face, no internet needed. */
export function InPersonReceiptSection({ record, user, save, setToast }) {
  const [question, setQuestion] = useState(null);
  const [scanning, setScanning] = useState(false);
  const done = record.receiptStatus === "received" && record.receiptMethod === "in_person";
  const start = () => {
    const nonce = record.offlineReceipt?.nonce || randomNonce();
    const q = { r: record.id, a: Number(record.amount), c: record.currency || "USD", n: nonce, s: user.id, sn: user.name };
    // Remember the one-time code on the record, so only the answer to this question is accepted.
    save((d) => ({ ...d, records: d.records.map((r) => (r.id === record.id ? { ...r, offlineReceipt: { nonce, createdAt: Date.now() } } : r)) }));
    setQuestion(q);
  };
  const onScan = (text) => {
    setScanning(false);
    const ans = decodeCode("DCR2", text);
    if (!ans) return setToast(decodeCode("DCR1", text) ? tx("That's your own question code. Scan the receiver's answer.") : tx("That isn't a DataChat receipt answer."));
    if (ans.r !== question.r || ans.n !== question.n || Number(ans.a) !== question.a || ans.c !== question.c)
      return setToast(tx("That answer is for a different transaction or an older question."));
    const received = Boolean(ans.ok);
    save((d) => ({
      ...d,
      records: d.records.map((r) =>
        r.id === record.id
          ? {
              ...r,
              ...(received ? { status: "Completed", tag: "Received" } : { tag: "Not received" }),
              receiptStatus: received ? "received" : "not_received",
              receiptMethod: "in_person",
              receivedBy: ans.un || "Receiver",
              receivedAt: new Date(Number(ans.t) || Date.now()).toISOString(),
              receiptProof: ans,
              receiptVerified: false,
            }
          : r,
      ),
    }));
    setQuestion(null);
    setToast(received ? tx("{0} confirmed it in person", ans.un || "The receiver") : tx("{0} says it did not arrive", ans.un || "The receiver"));
    window.dispatchEvent(new CustomEvent(RECEIPTS_UPLOAD));
  };
  return (
    <div className="receipt-ask">
      <div className="premium-note">
        <WifiOff size={18} />
        <div>
          <b>{tx("Confirm in person, no internet needed")}</b>
          <small>
           {tx("The receiver scans your code with DataChat and taps \"I received it\". Then you scan the code their phone shows. Their answer is signed on their phone, so it can't be faked.")}
          </small>
        </div>
      </div>
      {done ? (
        <p className="receipt-sent">
          <CheckCircle2 size={15} /> {tx("Confirmed in person by")} {record.receivedBy}
          {record.receiptVerified ? tx(" · verified") : tx(" · will be verified when online")}
        </p>
      ) : !question ? (
        <button className="secondary" onClick={start}>
          <QrCode size={16} /> {tx("Show confirmation code")}
        </button>
      ) : (
        <div className="receipt-inperson">
          <QrImage text={encodeCode("DCR1", question)} label={tx("Receipt confirmation code for {0}", record.id)} />
          <ol>
            <li>{tx("The receiver opens DataChat › Transactions ›")} <b>{tx("Confirm a payment")}</b> {tx("and scans this.")}</li>
            <li>{tx("They tap \"I received it\". Their phone shows an answer code.")}</li>
            <li>{tx("Scan their answer:")}</li>
          </ol>
          <button className="primary" onClick={() => setScanning(true)}>
            <ScanLine size={16} /> {tx("Scan their answer")}
          </button>
        </div>
      )}
      {scanning && <QrScanner title={tx("Scan the receiver's answer")} hint={tx("Point the camera at the code on the receiver's phone.")} onResult={onScan} close={() => setScanning(false)} />}
    </div>
  );
}

/** The receiver: confirm a payment from a scanned question code, then show the signed answer. */
export function ReceiptAskModal({ code, user, close, setToast }) {
  useBack(true, close);
  const q = decodeCode("DCR1", code);
  const [answerCode, setAnswerCode] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = q && typeof q.r === "string" && Number(q.a) > 0 && typeof q.c === "string" && typeof q.n === "string";
  const answer = async (ok) => {
    setBusy(true);
    try {
      const a = { r: q.r, a: q.a, c: q.c, n: q.n, ok, u: user.id, un: user.name, t: Date.now() };
      const { keyId, signature } = await signWithDeviceKey(user.id, answerMessage(a));
      setAnswerCode(encodeCode("DCR2", { ...a, k: keyId, sig: signatureToB64(signature) }));
      window.dispatchEvent(new CustomEvent(RECEIPTS_UPLOAD)); // registers this phone's key when online
    } catch (e) {
      setToast(tx("Could not create the answer: {0}", e.message));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal receipt-ask-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-ask-title">
        <div className="modal-head">
          <h2 id="receipt-ask-title">{answerCode ? tx("Show this to the sender") : tx("Confirm a payment")}</h2>
          <button className="icon-btn" onClick={close} aria-label={tx("Close")}>
            <XCircle size={18} />
          </button>
        </div>
        {!valid ? (
          <p className="muted">{tx("This isn't a DataChat payment confirmation code.")}</p>
        ) : answerCode ? (
          <div className="receipt-inperson">
            <QrImage text={answerCode} label={tx("Your signed answer")} />
            <p className="muted">
              {q.sn || tx("The sender")} {tx("scans this to finish. It works without internet and is signed by your phone, so nobody can change it.")}
            </p>
            <button className="secondary" onClick={close}>
             {tx("Done")}
            </button>
          </div>
        ) : (
          <div className="receipt-card them" style={{ width: "100%" }}>
            <span className="receipt-kicker">{tx("From")} {q.sn || tx("a DataChat member")}</span>
            <b className="receipt-amount">{money(q.a, q.c)}</b>
            <span className="receipt-ref">{tx("Reference")} {q.r}</span>
            <div className="receipt-actions">
              <button className="primary" disabled={busy} onClick={() => answer(true)}>
                <CheckCircle2 size={16} /> {tx("I received it")}
              </button>
              <button className="secondary" disabled={busy} onClick={() => answer(false)}>
                <XCircle size={16} /> {tx("Not received")}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export const RECEIPTS_UPLOAD = "datachat:receipts-upload";

/**
 * When online: registers this phone's public key, and uploads in-person
 * answers the sender scanned offline so the server can check them.
 */
export function useOfflineReceiptUpload({ enabled, userId, save, records }) {
  const live = useRef({ save, records });
  live.current = { save, records };
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let stopped = false;
    const run = async () => {
      try {
        const key = await getDeviceKey(userId);
        const flag = `dc-receipt-key-${userId}-${key.keyId}`;
        if (!localStorage.getItem(flag)) {
          await registerReceiptKey(key.keyId, key.publicJwk);
          localStorage.setItem(flag, "1");
        }
      } catch {
        /* offline or storage blocked: try again later */
      }
      const waiting = live.current.records.filter((r) => r.owner === userId && r.receiptProof && !r.receiptVerified && !r.receiptRejected);
      for (const r of waiting) {
        if (stopped) return;
        let patch = null;
        try {
          await uploadOfflineReceipt({ reference: r.id, amount: Number(r.amount), currency: r.currency || "USD", nonce: r.offlineReceipt?.nonce || r.receiptProof.n, answer: r.receiptProof });
          patch = { receiptVerified: true };
        } catch (e) {
          if (e.status === 422 || e.status === 400)
            patch = { receiptRejected: true, receiptVerified: false, tag: "Proof rejected", receiptStatus: "rejected", status: "Pending" };
          // 409: the receiver's phone hasn't registered yet; network errors: try later.
        }
        if (patch) live.current.save((d) => ({ ...d, records: d.records.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }));
      }
    };
    run();
    const timer = setInterval(run, 120_000);
    window.addEventListener("online", run);
    window.addEventListener(RECEIPTS_UPLOAD, run);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener(RECEIPTS_UPLOAD, run);
    };
  }, [enabled, userId]);
}
