/**
 * Community credit, in the app (shared/credit.js keeps the ledger).
 *  - CreditPanel: Community > Credit. Your own credit in each group, and for
 *    groups you run, every member's credit with "Give credit" / "Repayment".
 *  - DeliverFromCreditModal: from a transaction, deduct it from your credit.
 * The server decides every balance; the app only shows what it returns.
 */
import React, { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, HandCoins, RotateCcw, Wallet } from "lucide-react";
import { Select } from "./ui/Select";
import {
  deliverFromCredit,
  getCommunityCredit,
  grantCredit,
  listMyCredit,
  recordRepayment,
  reverseCreditDelivery,
} from "./cloud/cloudClient";

const fmt = (n, c) => `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (ms) => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
const KIND = {
  grant: ["Credit given", ArrowDownLeft, "plus"],
  repayment: ["Repayment", ArrowDownLeft, "plus"],
  delivery: ["Delivered", ArrowUpRight, "minus"],
  reversal: ["Delivery undone", RotateCcw, "plus"],
};

function Meter({ line }) {
  const used = line.given > 0 ? Math.min(1, Math.max(0, 1 - line.available / line.given)) : 0;
  return (
    <div className="credit-meter" aria-label={`${Math.round(used * 100)}% used`}>
      <i style={{ width: `${used * 100}%` }} />
    </div>
  );
}

function Entries({ entries, currency }) {
  if (!entries?.length) return <p className="muted credit-empty">No activity yet.</p>;
  return (
    <ul className="credit-entries">
      {entries.map((e) => {
        const [label, IconC, sign] = KIND[e.kind] || [e.kind, Wallet, ""];
        return (
          <li key={e.id}>
            <span className={`credit-kind ${sign}`}>
              <IconC size={14} />
            </span>
            <span>
              <b>{label}</b>
              <small>{[e.reference, e.note, e.by && `by ${e.by}`, when(e.createdAt)].filter(Boolean).join(" · ")}</small>
            </span>
            <em className={sign}>
              {e.amount > 0 ? "+" : "−"}
              {fmt(Math.abs(e.amount), currency)}
            </em>
          </li>
        );
      })}
    </ul>
  );
}

function LineCard({ line, title, actions }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="credit-card">
      <div className="credit-top">
        <div>
          <small>{title}</small>
          <b className="credit-available">{fmt(line.available, line.currency)}</b>
          <small>available</small>
        </div>
        <Wallet size={22} className="credit-icon" />
      </div>
      <Meter line={line} />
      <div className="credit-stats">
        <span>
          Given <b>{fmt(line.given, line.currency)}</b>
        </span>
        <span>
          Delivered <b>{fmt(line.delivered, line.currency)}</b>
        </span>
      </div>
      {actions}
      <button type="button" className="credit-more" onClick={() => setOpen((x) => !x)}>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />} {open ? "Hide history" : "History"}
      </button>
      {open && <Entries entries={line.entries} currency={line.currency} />}
    </article>
  );
}

function AmountForm({ title, submitLabel, currencies, fixedCurrency, onSubmit, close }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal credit-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
        </div>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            setBusy(true);
            const ok = await onSubmit(f);
            setBusy(false);
            if (ok) close();
          }}
        >
          <label>
            Amount
            <div className="row-fields">
              <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="0.00" />
              {fixedCurrency ? (
                <input value={fixedCurrency} readOnly aria-label="Currency" className="currency-fixed" />
              ) : (
                <Select name="currency" defaultValue={currencies[0]} aria-label="Currency">
                  {currencies.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              )}
            </div>
          </label>
          <label>
            Note (optional)
            <input name="note" maxLength={200} placeholder="e.g. Weekly float, cash handed back" />
          </label>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={close}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              <HandCoins size={16} />
              {busy ? "Saving…" : submitLabel}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** Community > Credit */
export function CreditPanel({ groups, setToast, currencies }) {
  const [lines, setLines] = useState(null);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState({});
  const [form, setForm] = useState(null);
  const owned = (groups || []).filter((g) => g.canManage);
  const load = () =>
    listMyCredit()
      .then((l) => (setLines(l), setError("")))
      .catch((e) => setError(e.message));
  const loadGroup = (id) =>
    getCommunityCredit(id)
      .then((v) => setManaged((m) => ({ ...m, [id]: v })))
      .catch((e) => setToast(e.message));
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    owned.forEach((g) => loadGroup(g.id));
  }, [owned.map((g) => g.id).join(",")]);

  const run = async (fn, done) => {
    try {
      const r = await fn();
      setToast(done(r));
      load();
      owned.forEach((g) => loadGroup(g.id));
      return true;
    } catch (e) {
      setToast(e.message);
      return false;
    }
  };

  return (
    <div className="credit-panel">
      <h3 className="credit-heading">Your credit</h3>
      {error && <div className="error">{error}</div>}
      {!lines && !error && <p className="muted">Loading…</p>}
      {lines && !lines.length && (
        <p className="muted credit-empty">
          No credit yet. When a group owner gives you credit, it shows here, and each transaction you deliver is deducted from it.
        </p>
      )}
      <div className="credit-grid">
        {(lines || []).map((l) => (
          <LineCard key={l.id} line={l} title={l.communityName} />
        ))}
      </div>

      {owned.map((g) => {
        const view = managed[g.id];
        const others = view ? view.members.filter((m) => m.role !== "owner") : [];
        return (
          <section key={g.id} className="credit-group">
            <h3 className="credit-heading">
              Members of {g.name}
              <small>You run this group</small>
            </h3>
            {!view && <p className="muted">Loading…</p>}
            {others.map((m) => (
              <div key={m.userId} className="credit-member">
                <div className="credit-member-head">
                  <b>{m.name}</b>
                  <button className="secondary compact" onClick={() => setForm({ kind: "grant", group: g, member: m })}>
                    <HandCoins size={15} /> Give credit
                  </button>
                </div>
                {m.lines.length ? (
                  <div className="credit-grid">
                    {m.lines.map((l) => (
                      <LineCard
                        key={l.id}
                        line={l}
                        title={`${m.name} · ${l.currency}`}
                        actions={
                          <button className="secondary compact" onClick={() => setForm({ kind: "repay", group: g, member: m, line: l })}>
                            <ArrowDownLeft size={15} /> Record repayment
                          </button>
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <p className="muted credit-empty">No credit given yet.</p>
                )}
              </div>
            ))}
            {view && !others.length && <p className="muted credit-empty">No members yet. Approve join requests in Groups first.</p>}
          </section>
        );
      })}

      {form?.kind === "grant" && (
        <AmountForm
          title={`Give ${form.member.name} credit`}
          submitLabel="Give credit"
          currencies={currencies}
          close={() => setForm(null)}
          onSubmit={(f) =>
            run(
              () => grantCredit({ communityId: form.group.id, memberId: form.member.userId, currency: f.currency, amount: f.amount, note: f.note }),
              (r) => `Credit given. ${form.member.name} now has ${fmt(r.available, f.currency)} available.`,
            )
          }
        />
      )}
      {form?.kind === "repay" && (
        <AmountForm
          title={`Repayment from ${form.member.name}`}
          submitLabel="Record repayment"
          fixedCurrency={form.line.currency}
          close={() => setForm(null)}
          onSubmit={(f) =>
            run(
              () => recordRepayment({ lineId: form.line.id, amount: f.amount, note: f.note }),
              (r) => `Repayment recorded. ${fmt(r.available, form.line.currency)} available.`,
            )
          }
        />
      )}
    </div>
  );
}

/** From a transaction: deduct it from your credit (or undo that). */
export function DeliverFromCreditModal({ record, save, close, setToast }) {
  const [lines, setLines] = useState(null);
  const [lineId, setLineId] = useState("");
  const [busy, setBusy] = useState(false);
  const currency = record.currency || "USD";
  const amount = Number(record.amount) || 0;
  useEffect(() => {
    listMyCredit()
      .then((all) => {
        const usable = all.filter((l) => l.currency === currency && l.status === "active");
        setLines(usable);
        setLineId(record.creditLineId || usable[0]?.id || "");
      })
      .catch((e) => (setToast(e.message), setLines([])));
  }, [record.id]);
  const line = lines?.find((l) => l.id === lineId);
  const already = Boolean(record.creditLineId);
  const enough = line && line.available >= amount;
  const update = (changes) => save((d) => ({ ...d, records: d.records.map((r) => (r.id === record.id ? { ...r, ...changes } : r)) }));

  const deliver = async () => {
    setBusy(true);
    try {
      const r = await deliverFromCredit({ lineId, reference: record.id, amount, currency });
      update({
        status: "Completed",
        tag: "Delivered",
        creditLineId: lineId,
        creditCommunity: line.communityName,
        creditDeliveredAt: new Date().toISOString(),
      });
      setToast(`${fmt(amount, currency)} delivered from ${line.communityName} credit. ${fmt(r.available, currency)} left.`);
      close();
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    setBusy(true);
    try {
      const r = await reverseCreditDelivery({ lineId: record.creditLineId, reference: record.id });
      update({ creditLineId: null, creditCommunity: null, creditDeliveredAt: null, status: "Pending", tag: "Pending review" });
      setToast(`Delivery undone. ${fmt(r.available, currency)} available again.`);
      close();
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal credit-modal" role="dialog" aria-modal="true" aria-label="Deliver from credit">
        <div className="modal-head">
          <h2>{already ? "Delivered from credit" : "Deliver from credit"}</h2>
        </div>
        <div className="credit-deliver">
          <div className="credit-deliver-tx">
            <span>
              <b>{record.id}</b>
              <small>to {record.receiver}</small>
            </span>
            <b>{fmt(amount, currency)}</b>
          </div>
          {!lines && <p className="muted">Loading your credit…</p>}
          {lines && !lines.length && !already && (
            <p className="muted">You have no {currency} credit. A group owner can give you credit in Community › Credit.</p>
          )}
          {lines && lines.length > 0 && !already && (
            <>
              <label>
                Deduct from
                <Select value={lineId} onChange={(e) => setLineId(e.target.value)} aria-label="Credit to use">
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.communityName} · {fmt(l.available, l.currency)} available
                    </option>
                  ))}
                </Select>
              </label>
              {line && (
                <div className={`credit-after ${enough ? "" : "short"}`}>
                  <span>Available now</span>
                  <b>{fmt(line.available, currency)}</b>
                  <span>After this delivery</span>
                  <b>{fmt(line.available - amount, currency)}</b>
                </div>
              )}
              {line && !enough && <p className="error">Not enough credit for this transaction. Ask the group owner for more, or record a repayment first.</p>}
            </>
          )}
          {already && (
            <p className="muted">
              Deducted from {record.creditCommunity || "your credit"}
              {record.creditDeliveredAt ? ` on ${new Date(record.creditDeliveredAt).toLocaleDateString()}` : ""}. If it was a mistake or the
              transfer was cancelled, undo it and the amount goes back.
            </p>
          )}
          <div className="modal-actions">
            <button className="secondary" onClick={close}>
              Close
            </button>
            {already ? (
              <button className="secondary" disabled={busy} onClick={undo}>
                <RotateCcw size={16} /> Undo delivery
              </button>
            ) : (
              <button className="primary" disabled={busy || !line || !enough} onClick={deliver}>
                <Wallet size={16} /> {busy ? "Delivering…" : "Deliver"}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
