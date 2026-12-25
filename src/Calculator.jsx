/**
 * The chat calculator: a pocket calculator and a currency exchange at the
 * member's own rate. "Send to chat" hands the numbers to onSend; the maths
 * and the card's contents come from src/lib/calculator.js.
 */
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ArrowUpDown, Calculator as CalculatorIcon, Delete, Send } from "lucide-react";
import { Select } from "./ui/Select";
import { getFxRates } from "./services/publicApis";
import { evaluate, exchange, formatMoney, formatValue, isSum, loadRates, pressKey, rateFor, readCalculation, rememberRate, sumLines } from "./lib/calculator";
import { tx } from "./i18n/index.js";

const KEYS = ["clear", "back", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "="];
const TYPED = { "*": "×", x: "×", "/": "÷", "-": "−", ",": ".", Backspace: "back", Delete: "clear", Enter: "=" };

function KeyLabel({ name }) {
  if (name === "clear") return "C";
  if (name === "back") return <Delete size={20} strokeWidth={1.8} />;
  return name;
}

/** A sum written downwards, one number per line. */
function SumLines({ expression }) {
  return (
    <div className="sum-lines" dir="ltr">
      {sumLines(expression).map((line, i) => (
        <span key={i}>
          <i>{line.operator}</i>
          <span>{line.text}</span>
        </span>
      ))}
    </div>
  );
}

function SumTab({ start, onSend }) {
  const [expression, setExpression] = useState(start);
  // After "=": the sum that was worked out. The next digit starts afresh.
  const [finished, setFinished] = useState("");
  const padRef = useRef(null);
  useEffect(() => padRef.current?.focus({ preventScroll: true }), []);
  const linesRef = useRef(null);
  // The newest number stays in view.
  useEffect(() => {
    linesRef.current.scrollTop = linesRef.current.scrollHeight;
  }, [expression, finished]);
  const answer = evaluate(expression);
  const sum = finished || (isSum(expression) && answer.value ? expression : "");
  const press = (key) => {
    if (key === "=") {
      if (!isSum(expression) || !answer.value) return;
      setFinished(expression);
      setExpression(formatValue(answer.value).replace(/,/g, ""));
      return;
    }
    setExpression(pressKey(finished && /[\d.]/.test(key) ? "" : expression, key));
    setFinished("");
  };
  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && e.target !== padRef.current) return; // the focused key itself
    const key = TYPED[e.key] || e.key;
    if (!KEYS.includes(key)) return;
    e.preventDefault();
    press(key);
  };
  const message =
    answer.error === "zero" ? tx("Can't divide by zero.") : answer.error === "large" ? tx("This number is too large.") : sum ? `= ${formatValue(answer.value)}` : "";
  return (
    <>
      <div className="calc-sum" ref={padRef} tabIndex={-1} onKeyDown={onKeyDown} dir="ltr">
        <div className="calc-display" aria-live="polite">
          <div className="calc-lines" ref={linesRef}>
            <SumLines expression={finished || expression || "0"} />
          </div>
          <b className={answer.error === "zero" || answer.error === "large" ? "calc-error" : ""}>{message || "\u00a0"}</b>
        </div>
        <div className="calc-keys">
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={/^[\d.]$/.test(key) ? (key === "0" ? "zero" : "") : key === "=" ? "equals" : "operator"}
              onClick={() => press(key)}
              aria-label={key === "clear" ? tx("Clear") : key === "back" ? tx("Delete") : undefined}
            >
              <KeyLabel name={key} />
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="primary full calc-send" disabled={!sum} onClick={() => onSend({ kind: "sum", expression: sum })}>
        <Send size={18} strokeWidth={1.8} /> {tx("Send to chat")}
      </button>
    </>
  );
}

function ExchangeTab({ start, userId, currencies, onSend }) {
  const [deal, setDeal] = useState(() => {
    if (start) return start;
    const { rates, from, to } = loadRates(userId);
    return { from, to, ...rateFor(rates, from, to), amount: "", fee: "", feeType: "fixed" };
  });
  const [reference, setReference] = useState(null);
  const { from, to, base, rate, amount, fee, feeType } = deal;
  const quote = base === from ? to : from;
  const change = (part) => setDeal((d) => ({ ...d, ...part }));
  // Picking the other side's currency swaps them, so they always differ.
  const pick = (side, code) => {
    const other = side === "from" ? to : from;
    const next = side === "from" ? { from: code, to: code === other ? from : other } : { to: code, from: code === other ? to : other };
    const swapped = next.from === to && next.to === from;
    change(swapped ? next : { ...next, ...rateFor(loadRates(userId).rates, next.from, next.to) });
  };
  useEffect(() => {
    const controller = new AbortController();
    setReference(null);
    getFxRates(base, [quote], { signal: controller.signal })
      .then((live) => live.rates[quote] > 0 && setReference({ value: live.rates[quote], date: live.date }))
      .catch(() => {}); // offline, or no reference for this pair: the typed rate is all we need
    return () => controller.abort();
  }, [base, quote]);
  const done = exchange(deal);
  const card = done.error ? null : readCalculation({ kind: "exchange", ...deal });
  const problem = { fee: tx("Enter the fee as a number."), feeTooBig: tx("The fee is larger than the amount."), large: tx("This number is too large.") }[done.error];
  const options = [...new Set([from, to, ...currencies])];
  const send = (e) => {
    e.preventDefault();
    if (!card) return;
    rememberRate(userId, deal);
    onSend({ kind: "exchange", ...deal });
  };
  return (
    <form className="calc-exchange" onSubmit={send}>
      <label>
        {tx("Amount")}
        <input inputMode="decimal" autoComplete="off" dir="ltr" placeholder="0" value={amount} onChange={(e) => change({ amount: e.target.value })} />
      </label>
      <div className="calc-pair">
        <label>
          {tx("From")}
          <Select value={from} onChange={(e) => pick("from", e.target.value)} aria-label={tx("From")}>
            {options.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </label>
        <button type="button" className="icon-btn" onClick={() => change({ from: to, to: from })} aria-label={tx("Swap currencies")} title={tx("Swap currencies")}>
          <ArrowLeftRight size={18} strokeWidth={1.8} />
        </button>
        <label>
          {tx("To")}
          <Select value={to} onChange={(e) => pick("to", e.target.value)} aria-label={tx("To")}>
            {options.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </label>
      </div>
      <div className="calc-field">
        <label htmlFor="calc-rate">{tx("Your rate")}</label>
        <div className="calc-rate" dir="ltr">
          <span>1 {base} =</span>
          <input id="calc-rate" inputMode="decimal" autoComplete="off" placeholder="0" value={rate} onChange={(e) => change({ rate: e.target.value })} />
          <span>{quote}</span>
          <button type="button" className="icon-btn" onClick={() => change({ base: quote, rate: "" })} aria-label={tx("Give the rate the other way round")} title={tx("Give the rate the other way round")}>
            <ArrowUpDown size={16} strokeWidth={1.8} />
          </button>
        </div>
        {/* The marks keep "1 USD = 160 ETB" left to right inside Arabic text. */}
        {reference && <small>{tx("Reference rate: {0}", `\u20661 ${base} = ${reference.value.toLocaleString("en-US", { maximumSignificantDigits: 6 })} ${quote}\u2069 (${reference.date})`)}</small>}
      </div>
      <div className="calc-field">
        <label htmlFor="calc-fee">{tx("Fee (optional)")}</label>
        <div className="calc-fee">
          <input id="calc-fee" inputMode="decimal" autoComplete="off" dir="ltr" placeholder="0" value={fee} onChange={(e) => change({ fee: e.target.value })} />
          <div className="calc-fee-type" role="group" aria-label={tx("Fee (optional)")}>
            <button type="button" aria-pressed={feeType === "fixed"} onClick={() => change({ feeType: "fixed" })}>{from}</button>
            <button type="button" aria-pressed={feeType === "percent"} onClick={() => change({ feeType: "percent" })}>%</button>
          </div>
        </div>
      </div>
      <div className={`calc-result ${card ? "ready" : ""}`} aria-live="polite">
        {card ? (
          <>
            <small dir="ltr">{card.amount}{card.fee ? ` − ${formatMoney(done.feeAmount)} ${from}` : ""} =</small>
            <b dir="ltr">{card.result}</b>
          </>
        ) : (
          <small className={problem ? "calc-error" : ""}>{problem || tx("Enter an amount and your rate.")}</small>
        )}
      </div>
      <button className="primary full calc-send" disabled={!card}>
        <Send size={18} strokeWidth={1.8} /> {tx("Send to chat")}
      </button>
    </form>
  );
}

/** `start`: a calculation from a card to open with, or null. */
export function Calculator({ start, userId, currencies, onSend }) {
  const [tab, setTab] = useState(start?.kind || "sum");
  return (
    <div className="calculator">
      <div className="seg-tabs" role="tablist" aria-label={tx("Calculator")}>
        <button type="button" role="tab" aria-selected={tab === "sum"} className={tab === "sum" ? "active" : ""} onClick={() => setTab("sum")}>{tx("Calculator")}</button>
        <button type="button" role="tab" aria-selected={tab === "exchange"} className={tab === "exchange" ? "active" : ""} onClick={() => setTab("exchange")}>{tx("Currency exchange")}</button>
      </div>
      {tab === "sum" ? (
        <SumTab start={start?.expression || ""} onSend={onSend} />
      ) : (
        <ExchangeTab start={start?.input} userId={userId} currencies={currencies} onSend={onSend} />
      )}
    </div>
  );
}

/** A calculation inside a chat bubble. `card` comes from readCalculation. */
export function CalculationCard({ card, onOpen }) {
  return (
    <div className="calc-card">
      <span className="calc-card-kind"><CalculatorIcon size={14} strokeWidth={1.8} /> {card.kind === "sum" ? tx("Calculator") : tx("Currency exchange")}</span>
      {card.kind === "sum" ? (
        <div className="calc-card-sum" dir="ltr">
          <SumLines expression={card.expression.replace(/[+−×÷]+$/, "")} />
          <b>= {card.result}</b>
        </div>
      ) : (
        <>
          <span dir="ltr">{card.amount} =</span>
          <b dir="ltr">{card.result}</b>
        </>
      )}
      {card.kind === "exchange" && (
        <dl>
          <div><dt>{tx("Rate")}</dt><dd dir="ltr">1 {card.base} = {card.rate} {card.quote}</dd></div>
          <div><dt>{tx("Fee")}</dt><dd dir="ltr">{card.fee || tx("None")}</dd></div>
          {card.afterFee && <div><dt>{tx("After fee")}</dt><dd dir="ltr">{card.afterFee}</dd></div>}
        </dl>
      )}
      <button type="button" className="calc-card-open" onClick={() => onOpen(card)}>{tx("Open in calculator")}</button>
    </div>
  );
}
