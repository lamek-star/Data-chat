/**
 * Community credit, in the app (shared/credit.js keeps the ledger).
 *
 * How it works: a sender asks you to pay cash to someone. You pay with your
 * own money, so the sender owes you. The group owner sets each sender's
 * credit limit (how much they may owe); repaying restores it.
 *
 *  - CreditPanel (Community > Credit): what others owe you, what you owe,
 *    and for groups you run, every member's limit plus a report.
 *  - DeliverFromCreditModal: from a transaction, "deliver on credit" for the
 *    sender who asked you.
 *  - CreditReport: per community, exportable as CSV.
 * The server decides every balance; the app only shows what it returns.
 */
import React, { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, Download, FileBarChart, HandCoins, RotateCcw, Wallet, X } from "lucide-react";
import { Select } from "./ui/Select";
import { saveFile } from "./lib/saveFile";
import {
  deliverFromCredit,
  getCommunityCredit,
  getCommunityCreditEntries,
  listMyCreditEntries,
  grantCredit,
  listCreditSenders,
  listMyCredit,
  recordRepayment,
  reverseCreditDelivery,
} from "./cloud/cloudClient";

const fmt = (n, c) => `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (ms) => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
const KIND = {
  grant: ["Limit raised", ArrowDownLeft, "plus"],
  repayment: ["Repaid", ArrowDownLeft, "plus"],
  delivery: ["Delivered", ArrowUpRight, "minus"],
  reversal: ["Delivery undone", RotateCcw, "plus"],
};

function Entries({ entries, currency, showCreditor }) {
  if (!entries?.length) return <p className="muted credit-empty">No activity yet.</p>;
  return (
    <ul className="credit-entries">
      {entries.map((e) => {
        const [label, IconC, sign] = KIND[e.kind] || [e.kind, Wallet, ""];
        const who = e.kind === "delivery" && showCreditor && e.creditor ? `by ${e.creditor}` : e.by && `by ${e.by}`;
        return (
          <li key={e.id}>
            <span className={`credit-kind ${sign}`}>
              <IconC size={14} />
            </span>
            <span>
              <b>{label}</b>
              <small>{[e.reference, e.note, who, when(e.createdAt)].filter(Boolean).join(" · ")}</small>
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

function History({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="credit-more" onClick={() => setOpen((x) => !x)}>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />} {open ? "Hide history" : "History"}
      </button>
      {open && children}
    </>
  );
}

/** A sender's limit: available, owed, and to whom. */
function LimitCard({ line, title, actions, showCreditor }) {
  const used = line.limit > 0 ? Math.min(1, Math.max(0, line.owed / line.limit)) : 0;
  return (
    <article className="credit-card">
      <div className="credit-top">
        <div>
          <small>{title}</small>
          <b className="credit-available">{fmt(line.available, line.currency)}</b>
          <small>available of {fmt(line.limit, line.currency)} limit</small>
        </div>
        <Wallet size={22} className="credit-icon" />
      </div>
      <div className="credit-meter" aria-label={`${Math.round(used * 100)}% used`}>
        <i style={{ width: `${used * 100}%` }} />
      </div>
      {line.owedTo?.length > 0 ? (
        <ul className="credit-owes">
          {line.owedTo.map((d) => (
            <li key={d.userId}>
              <span>Owes {d.name}</span>
              <b>{fmt(d.amount, line.currency)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <small className="muted">Owes nobody right now.</small>
      )}
      {actions}
      <History>
        <Entries entries={line.entries} currency={line.currency} showCreditor={showCreditor} />
      </History>
    </article>
  );
}

function AmountForm({ title, subtitle, submitLabel, currencies, fixedCurrency, max, onSubmit, close }) {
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
          {subtitle && <p className="muted">{subtitle}</p>}
          <label>
            Amount
            <div className="row-fields">
              <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={max || undefined} required placeholder="0.00" />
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
            <input name="note" maxLength={200} placeholder="e.g. Paid in cash at the shop" />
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

const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
// A BOM so Excel reads names in Amharic/Tigrinya correctly; CRLF line ends for Excel too.
const toCsv = (rows) => "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
const pad = (n) => String(n).padStart(2, "0");
const stamp = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const KIND_LABEL = { grant: "Limit raised", delivery: "Delivered", repayment: "Repaid", reversal: "Delivery undone" };
const safeName = (s) => String(s).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "community";
const today = () => new Date().toISOString().slice(0, 10);
async function exportFile(name, rows, setToast, done) {
  try {
    const r = await saveFile(name, toCsv(rows), "text/csv;charset=utf-8");
    if (r === "downloaded") setToast(done);
  } catch (e) {
    setToast(`Export failed: ${e.message}`);
  }
}

/** Per-community report: every member's limit, what they owe and to whom, with totals. */
export function CreditReport({ groupId, close, setToast }) {
  const [view, setView] = useState(null);
  useEffect(() => {
    getCommunityCredit(groupId)
      .then(setView)
      .catch((e) => (setToast(e.message), close()));
  }, [groupId]);
  const rows = (view?.members || []).flatMap((m) => m.lines.map((l) => ({ name: m.name, ...l })));
  const [busy, setBusy] = useState("");
  // Full report: summary per member, totals, then every entry (limits, deliveries, repayments, undos).
  const exportFull = async () => {
    setBusy("full");
    try {
      const { entries } = await getCommunityCreditEntries(groupId);
      const out = [
        [`${view.community.name} credit report`, `exported ${stamp(Date.now())}`],
        [],
        ["SUMMARY"],
        ["Member", "Currency", "Limit", "Owes", "Available", "Owes to"],
        ...rows.map((r) => [r.name, r.currency, r.limit, r.owed, r.available, r.owedTo.map((d) => `${d.name} ${d.amount}`).join("; ")]),
        ...(view.totals || []).map((t) => ["TOTAL", t.currency, t.limit, t.owed, t.available, ""]),
        [],
        ["ALL ENTRIES"],
        ["Date", "Type", "Member (sender)", "Delivered by / owed to", "Reference", "Amount", "Currency", "Recorded by", "Status", "Note"],
        ...entries.map((e) => [stamp(e.date), KIND_LABEL[e.kind] || e.kind, e.sender, e.deliveredBy, e.reference, e.amount, e.currency, e.recordedBy, e.undone ? "Undone" : "", e.note]),
      ];
      await exportFile(`${safeName(view.community.name)}-credit-report-${today()}.csv`, out, setToast, `Report exported: ${entries.length} entries`);
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy("");
    }
  };
  // Every delivered transaction in the community.
  const exportDeliveries = async () => {
    setBusy("deliveries");
    try {
      const { entries } = await getCommunityCreditEntries(groupId);
      const deliveries = entries.filter((e) => e.kind === "delivery");
      const out = [
        ["Date", "Reference", "Sender (owes)", "Delivered by (owed to)", "Amount", "Currency", "Status", "Note"],
        ...deliveries.map((e) => [stamp(e.date), e.reference, e.sender, e.deliveredBy, Math.abs(e.amount), e.currency, e.undone ? "Undone" : "Delivered", e.note]),
      ];
      await exportFile(`${safeName(view.community.name)}-deliveries-${today()}.csv`, out, setToast, `${deliveries.length} deliveries exported`);
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal credit-modal credit-report" role="dialog" aria-modal="true" aria-label="Credit report">
        <div className="modal-head">
          <h2>{view ? `${view.community.name}: credit report` : "Credit report"}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="credit-deliver">
          {!view && <p className="muted">Loading…</p>}
          {view && (
            <>
              <div className="credit-totals">
                {view.totals.length ? (
                  view.totals.map((t) => (
                    <div key={t.currency} className="credit-total">
                      <small>{t.currency}</small>
                      <span>
                        Limits <b>{fmt(t.limit, t.currency)}</b>
                      </span>
                      <span>
                        Owed <b className="owed">{fmt(t.owed, t.currency)}</b>
                      </span>
                      <span>
                        Available <b>{fmt(t.available, t.currency)}</b>
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="muted">No credit given in this group yet.</p>
                )}
              </div>
              {rows.length > 0 && (
                <div className="credit-table" role="table" aria-label="Credit by member">
                  <div role="row" className="head">
                    <span>Member</span>
                    <span>Owes</span>
                    <span>Available</span>
                  </div>
                  {rows.map((r) => (
                    <div role="row" key={r.id}>
                      <span>
                        <b>{r.name}</b>
                        <small>{r.owedTo.length ? r.owedTo.map((d) => `to ${d.name} ${fmt(d.amount, r.currency)}`).join(", ") : `limit ${fmt(r.limit, r.currency)}`}</small>
                      </span>
                      <span className={r.owed > 0 ? "owed" : ""}>{fmt(r.owed, r.currency)}</span>
                      <span>{fmt(r.available, r.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="credit-export-actions">
                <button className="primary" onClick={exportFull} disabled={!rows.length || Boolean(busy)}>
                  <Download size={16} /> {busy === "full" ? "Preparing…" : "Full report (CSV)"}
                </button>
                <button className="secondary" onClick={exportDeliveries} disabled={!rows.length || Boolean(busy)}>
                  <Download size={16} /> {busy === "deliveries" ? "Preparing…" : "All deliveries (CSV)"}
                </button>
                <button className="secondary" onClick={close}>
                  Close
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** Community > Credit */
export function CreditPanel({ groups, setToast, currencies }) {
  const [mine, setMine] = useState(null);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState({});
  const [form, setForm] = useState(null);
  const [report, setReport] = useState("");
  const owned = (groups || []).filter((g) => g.canManage);
  const load = () =>
    listMyCredit()
      .then((r) => (setMine(r), setError("")))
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
  const receivables = (mine?.receivables || []).filter((r) => r.owed > 0);
  const settled = (mine?.receivables || []).filter((r) => r.owed <= 0);

  return (
    <div className="credit-panel">
      <div className="credit-explain">
        <Wallet size={18} />
        <p>
          When someone asks you to pay cash for them and you use your own money, deliver it <b>on their credit</b> from the transaction. They then owe you,
          up to the limit their group owner sets.
        </p>
      </div>
      {mine && (mine.lines.length > 0 || (mine.receivables || []).length > 0) && (
        <button
          className="secondary compact credit-my-export"
          onClick={async () => {
            try {
              const entries = await listMyCreditEntries();
              const out = [
                ["Date", "Community", "Side", "Type", "Reference", "Sender", "Delivered by / owed to", "Amount", "Currency", "Status", "Note"],
                ...entries.map((e) => [
                  stamp(e.date),
                  e.community,
                  e.side === "for me" ? "For me (I owe)" : "By me (owed to me)",
                  KIND_LABEL[e.kind] || e.kind,
                  e.reference,
                  e.sender,
                  e.deliveredBy,
                  e.amount,
                  e.currency,
                  e.undone ? "Undone" : "",
                  e.note,
                ]),
              ];
              await exportFile(`my-credit-${today()}.csv`, out, setToast, `${entries.length} entries exported`);
            } catch (e) {
              setToast(e.message);
            }
          }}
        >
          <Download size={15} /> Export my credit (CSV)
        </button>
      )}
      {error && <div className="error">{error}</div>}
      {!mine && !error && <p className="muted">Loading…</p>}

      {mine && (
        <>
          <h3 className="credit-heading">Owed to you</h3>
          {receivables.length ? (
            <div className="credit-grid">
              {receivables.map((r) => (
                <article key={r.lineId} className="credit-card">
                  <div className="credit-top">
                    <div>
                      <small>{r.memberName} owes you</small>
                      <b className="credit-available owed">{fmt(r.owed, r.currency)}</b>
                      <small>{r.communityName}</small>
                    </div>
                    <ArrowDownLeft size={22} className="credit-icon" />
                  </div>
                  <button className="secondary compact" onClick={() => setForm({ kind: "repaid", rec: r })}>
                    <HandCoins size={15} /> {r.memberName} paid me back
                  </button>
                  <History>
                    <Entries entries={r.entries} currency={r.currency} />
                  </History>
                </article>
              ))}
            </div>
          ) : (
            <p className="muted credit-empty">
              Nobody owes you. Deliver a transaction on someone's credit from Transactions (wallet button){settled.length ? "; earlier debts are settled." : "."}
            </p>
          )}

          <h3 className="credit-heading">Your credit</h3>
          {mine.lines.length ? (
            <div className="credit-grid">
              {mine.lines.map((l) => (
                <LimitCard key={l.id} line={l} title={l.communityName} showCreditor />
              ))}
            </div>
          ) : (
            <p className="muted credit-empty">No credit limit yet. A group owner can give you one, so members can deliver cash for you.</p>
          )}
        </>
      )}

      {owned.map((g) => {
        const view = managed[g.id];
        const others = view ? view.members.filter((m) => m.role !== "owner") : [];
        return (
          <section key={g.id} className="credit-group">
            <div className="credit-group-head">
              <h3 className="credit-heading">
                Members of {g.name}
                <small>You run this group</small>
              </h3>
              <button className="secondary compact" onClick={() => setReport(g.id)}>
                <FileBarChart size={15} /> Report
              </button>
            </div>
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
                      <LimitCard key={l.id} line={l} title={`${m.name} · ${l.currency}`} showCreditor />
                    ))}
                  </div>
                ) : (
                  <p className="muted credit-empty">No credit limit yet.</p>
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
          subtitle={`How much more ${form.member.name} may owe members of ${form.group.name}.`}
          submitLabel="Give credit"
          currencies={currencies}
          close={() => setForm(null)}
          onSubmit={(f) =>
            run(
              () => grantCredit({ communityId: form.group.id, memberId: form.member.userId, currency: f.currency, amount: f.amount, note: f.note }),
              (r) => `Done. ${form.member.name} now has ${fmt(r.available, f.currency)} available.`,
            )
          }
        />
      )}
      {form?.kind === "repaid" && (
        <AmountForm
          title={`${form.rec.memberName} paid you back`}
          subtitle={`${form.rec.memberName} owes you ${fmt(form.rec.owed, form.rec.currency)}.`}
          submitLabel="Record repayment"
          fixedCurrency={form.rec.currency}
          max={form.rec.owed}
          close={() => setForm(null)}
          onSubmit={(f) =>
            run(
              () => recordRepayment({ lineId: form.rec.lineId, amount: f.amount, note: f.note }),
              (r) => (r.owed > 0 ? `Recorded. ${form.rec.memberName} still owes you ${fmt(r.owed, form.rec.currency)}.` : `Recorded. ${form.rec.memberName} is all settled.`),
            )
          }
        />
      )}
      {report && <CreditReport groupId={report} close={() => setReport("")} setToast={setToast} />}
    </div>
  );
}

/** From a transaction: you paid the cash for a sender; charge it to their credit (or undo that). */
export function DeliverFromCreditModal({ record, save, close, setToast }) {
  const [senders, setSenders] = useState(null);
  const [lineId, setLineId] = useState("");
  const [busy, setBusy] = useState(false);
  const currency = record.currency || "USD";
  const amount = Number(record.amount) || 0;
  useEffect(() => {
    listCreditSenders(currency)
      .then((list) => {
        setSenders(list);
        const byName = list.find((s) => s.memberName && record.sender && s.memberName.toLowerCase() === String(record.sender).toLowerCase());
        setLineId(record.creditLineId || byName?.lineId || list[0]?.lineId || "");
      })
      .catch((e) => (setToast(e.message), setSenders([])));
  }, [record.id]);
  const sender = senders?.find((s) => s.lineId === lineId);
  const already = Boolean(record.creditLineId);
  const enough = sender && sender.available >= amount;
  const update = (changes) => save((d) => ({ ...d, records: d.records.map((r) => (r.id === record.id ? { ...r, ...changes } : r)) }));

  const deliver = async () => {
    setBusy(true);
    try {
      const r = await deliverFromCredit({ lineId, reference: record.id, amount, currency });
      update({
        status: "Completed",
        tag: "Delivered on credit",
        creditLineId: lineId,
        creditSender: sender.memberName,
        creditCommunity: sender.communityName,
        creditDeliveredAt: new Date().toISOString(),
      });
      setToast(`Delivered on ${sender.memberName}'s credit. ${sender.memberName} owes you ${fmt(r.owedToYou, currency)}.`);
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
      await reverseCreditDelivery({ lineId: record.creditLineId, reference: record.id });
      update({ creditLineId: null, creditSender: null, creditCommunity: null, creditDeliveredAt: null, status: "Pending", tag: "Pending review" });
      setToast("Delivery undone; the amount is no longer owed.");
      close();
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal credit-modal" role="dialog" aria-modal="true" aria-label="Deliver on credit">
        <div className="modal-head">
          <h2>{already ? "Delivered on credit" : "Deliver on credit"}</h2>
        </div>
        <div className="credit-deliver">
          <div className="credit-deliver-tx">
            <span>
              <b>{record.id}</b>
              <small>cash to {record.receiver}</small>
            </span>
            <b>{fmt(amount, currency)}</b>
          </div>
          {!already && (
            <p className="muted">You pay the cash with your own money; the person who asked you owes it back to you.</p>
          )}
          {!senders && <p className="muted">Loading…</p>}
          {senders && !senders.length && !already && (
            <p className="muted">
              Nobody in your groups has {currency} credit yet. The group owner gives members credit in Community › Credit.
            </p>
          )}
          {senders && senders.length > 0 && !already && (
            <>
              <label>
                Who asked you to deliver this?
                <Select value={lineId} onChange={(e) => setLineId(e.target.value)} aria-label="Who asked you to deliver this?">
                  {senders.map((s) => (
                    <option key={s.lineId} value={s.lineId}>
                      {s.memberName} · {s.communityName}
                    </option>
                  ))}
                </Select>
              </label>
              {sender && (
                <div className={`credit-after ${enough ? "" : "short"}`}>
                  <span>{sender.memberName}'s credit available</span>
                  <b>{fmt(sender.available, currency)}</b>
                  <span>After this delivery</span>
                  <b>{fmt(sender.available - amount, currency)}</b>
                  <span>{sender.memberName} will owe you</span>
                  <b>+{fmt(amount, currency)}</b>
                </div>
              )}
              {sender && !enough && <p className="error">{sender.memberName} doesn't have enough credit for this. Ask the group owner to raise their limit.</p>}
            </>
          )}
          {already && (
            <p className="muted">
              Charged to {record.creditSender || "the sender"}'s credit in {record.creditCommunity || "your group"}
              {record.creditDeliveredAt ? ` on ${new Date(record.creditDeliveredAt).toLocaleDateString()}` : ""}; they owe you {fmt(amount, currency)}. If it was a
              mistake or the transfer was cancelled, undo it.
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
              <button className="primary" disabled={busy || !sender || !enough} onClick={deliver}>
                <Wallet size={16} /> {busy ? "Saving…" : "Deliver on credit"}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Reports page: a credit report for each group you run. */
export function CreditReportsSection({ setToast }) {
  const [groups, setGroups] = useState(null);
  const [open, setOpen] = useState("");
  useEffect(() => {
    import("./cloud/cloudClient").then(({ listCommunities }) =>
      listCommunities()
        .then((list) => setGroups(list.filter((g) => g.canManage)))
        .catch(() => setGroups([])),
    );
  }, []);
  if (!groups?.length) return null;
  return (
    <section className="panel credit-reports">
      <div className="panel-title">
        <div>
          <h2>Community credit</h2>
          <p>Limits, what each member owes and to whom, for the groups you run.</p>
        </div>
      </div>
      <div className="credit-report-list">
        {groups.map((g) => (
          <button key={g.id} className="secondary" onClick={() => setOpen(g.id)}>
            <FileBarChart size={16} /> {g.name}
          </button>
        ))}
      </div>
      {open && <CreditReport groupId={open} close={() => setOpen("")} setToast={setToast} />}
    </section>
  );
}
