/**
 * The chat calculator: sums, and currency exchange at a rate the member
 * types. Exact fractions (BigInt), never floating point, so 0.1 + 0.2 is
 * 0.3 and money is rounded once, at the end. Pure functions; tested in
 * tests/unit/calculator.test.js.
 */

const ZERO = BigInt(0);
const ONE = BigInt(1);
const HUNDRED = BigInt(100);
const pow10 = (n) => BigInt(`1${"0".repeat(n)}`);
const abs = (n) => (n < ZERO ? -n : n);

// A value is [numerator, denominator]; the denominator is always positive.
const add = ([a, b], [c, d]) => [a * d + c * b, b * d];
const subtract = ([a, b], [c, d]) => [a * d - c * b, b * d];
const multiply = ([a, b], [c, d]) => [a * c, b * d];
const divide = ([a, b], [c, d]) => (c < ZERO ? [-a * d, b * -c] : [a * d, b * c]);
const percentOf = (value, percent) => multiply(value, [percent[0], percent[1] * HUNDRED]);

const MAX_DIGITS = 15;
const tooLarge = ([n, d]) => abs(n) / d >= pow10(MAX_DIGITS);

/**
 * A typed positive number, or null. Reads "1,250.50", "0,5" (a decimal
 * comma) and Arabic digits.
 */
export function parseNumber(text) {
  let s = String(text ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/[\s٬]/g, "");
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d*,\d*$/.test(s)) s = s.replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const [whole, part = ""] = s.split(".");
  if (whole.replace(/^0+/, "").length > MAX_DIGITS || part.length > 10) return null;
  return [BigInt((whole || "0") + part), pow10(part.length)];
}

const group = (whole) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "1,234.5": rounded half up to `decimals`; `keepZeros` keeps "2.50". */
export function formatValue([n, d], decimals = 8, keepZeros = false) {
  const two = BigInt(2);
  const rounded = (abs(n) * pow10(decimals) * two + d) / (d * two);
  const digits = rounded.toString().padStart(decimals + 1, "0");
  let part = decimals ? digits.slice(-decimals) : "";
  if (!keepZeros || !/[1-9]/.test(part)) part = part.replace(/0+$/, "");
  const whole = decimals ? digits.slice(0, -decimals) : digits;
  return `${n < ZERO && rounded > ZERO ? "−" : ""}${group(whole)}${part ? `.${part}` : ""}`;
}

/** Money: two decimals, or more when the amount would otherwise show as 0. */
export const formatMoney = (value) =>
  value[0] !== ZERO && abs(value[0]) * HUNDRED < value[1] ? formatValue(value, 8) : formatValue(value, 2, true);

// ---------------------------------------------------------------- sums --

const OPERATORS = "+−×÷";
const isOperator = (c) => Boolean(c) && OPERATORS.includes(c);

/** The sum on the display after one key press. */
export function pressKey(expression, key) {
  const last = expression.slice(-1);
  if (key === "clear") return "";
  if (key === "back") return expression.slice(0, -1);
  if (expression.length >= 60) return expression;
  const number = expression.match(/[\d.]*$/)[0];
  if (/^\d$/.test(key)) {
    if (last === "%") return expression;
    if (number === "0") return expression.slice(0, -1) + key;
    return number.replace(".", "").length >= MAX_DIGITS ? expression : expression + key;
  }
  if (key === ".") return last === "%" || number.includes(".") ? expression : expression + (number ? "." : "0.");
  if (key === "%") return /\d/.test(last) ? expression + key : expression;
  if (isOperator(key)) {
    if (!expression || expression === "−") return key === "−" ? "−" : "";
    return (isOperator(last) || last === "." ? expression.slice(0, -1) : expression) + key;
  }
  return expression;
}

/** Has this sum got something to work out, not just one number? */
export const isSum = (expression) => /[\d%.][+−×÷]\.?\d|%/.test(expression);

/**
 * Works out a sum: { value } or { error: "zero" | "large" | "invalid" }.
 * × and ÷ come before + and −. "200 + 10%" adds 10% of 200, as on a pocket
 * calculator. An operator still waiting for its number is ignored.
 */
export function evaluate(expression) {
  const text = expression.replace(/[+−×÷]+$/, "");
  if (!/^−?[\d.]+%*([+−×÷][\d.]+%*)*$/.test(text)) return { error: "invalid" };
  const tokens = text.replace(/^−/, "0−").match(/[\d.]+%*|[+−×÷]/g);
  const operand = (token) => {
    const number = parseNumber(token.replace(/%/g, ""));
    return number && { value: number, percents: token.length - token.replace(/%/g, "").length };
  };
  const plain = ({ value, percents }) => [value[0], value[1] * pow10(percents * 2)];
  let total = null;
  let sign = "+";
  for (let i = 0; i < tokens.length; ) {
    const first = operand(tokens[i++]);
    if (!first) return { error: "invalid" };
    let term = plain(first);
    let single = true;
    while (tokens[i] === "×" || tokens[i] === "÷") {
      const operator = tokens[i++];
      const next = operand(tokens[i++]);
      if (!next) return { error: "invalid" };
      const by = plain(next);
      if (operator === "÷" && by[0] === ZERO) return { error: "zero" };
      term = operator === "×" ? multiply(term, by) : divide(term, by);
      single = false;
    }
    if (total && single && first.percents) term = multiply(total, term);
    total = !total ? term : sign === "+" ? add(total, term) : subtract(total, term);
    sign = tokens[i++];
  }
  return tooLarge(total) ? { error: "large" } : { value: total };
}

/** The sum for reading: "1,250 × 3". */
export const showExpression = (expression) =>
  expression
    .replace(/\d+(\.\d*)?/g, (n) => {
      const [whole, part] = n.split(".");
      return group(whole) + (part === undefined ? "" : `.${part}`);
    })
    .replace(/(.)([+−×÷])/g, "$1 $2 ")
    .trimEnd();

/**
 * The sum written downwards, one number per line: [{ operator, text }].
 * With + or − in the sum, "50 × 2" stays on one line, because × and ÷ are
 * worked out first: "100, + 50, × 2" would read as 300 instead of 200.
 */
export function sumLines(expression) {
  const mixed = /[+−]/.test(expression.slice(1));
  const lines = expression.match(mixed ? /^.[^+−]*|[+−][^+−]*/g : /^.[^×÷]*|[×÷][^×÷]*/g);
  return lines.map((line, i) => (i ? { operator: line[0], text: showExpression(line.slice(1)) } : { operator: "", text: showExpression(line) }));
}

// ------------------------------------------------------------ exchange --

/**
 * Converts `amount` of `from` into `to` at "1 base = rate quote", where base
 * and quote are those two currencies in either order (so the same deal works
 * both ways). The fee comes off the amount first.
 * Returns { result, feeAmount, afterFee } or { error }.
 */
export function exchange({ amount, from, to, base, rate, fee = "", feeType = "fixed" }) {
  const money = parseNumber(amount);
  const deal = parseNumber(rate);
  if (from === to) return { error: "same" };
  if (!money || !deal || money[0] === ZERO || deal[0] === ZERO) return { error: "incomplete" };
  const typedFee = String(fee).trim() ? parseNumber(fee) : [ZERO, ONE];
  if (!typedFee) return { error: "fee" };
  const feeAmount = feeType === "percent" ? percentOf(money, typedFee) : typedFee;
  const afterFee = subtract(money, feeAmount);
  if (afterFee[0] <= ZERO) return { error: "feeTooBig" };
  const result = from === base ? multiply(afterFee, deal) : divide(afterFee, deal);
  return tooLarge(result) ? { error: "large" } : { result, feeAmount, afterFee };
}

// ---------------------------------------------------------- chat cards --

const CODE = /^[A-Z]{3,5}$/;
const short = (text) => (typeof text === "string" && text.length <= 40 ? text : "");

/**
 * What a card shows, from the data in a message, or null if it isn't valid.
 * The answer is always worked out here, never read from the message, so a
 * card can't show a result its own numbers don't give.
 */
export function readCalculation(data) {
  if (!data || typeof data !== "object") return null;
  if (data.kind === "sum") {
    if (typeof data.expression !== "string" || data.expression.length > 60 || !isSum(data.expression)) return null;
    const { value } = evaluate(data.expression);
    if (!value) return null;
    return { kind: "sum", expression: data.expression, sum: showExpression(data.expression.replace(/[+−×÷]+$/, "")), result: formatValue(value) };
  }
  if (data.kind !== "exchange") return null;
  const { from, to, base } = data;
  if (![from, to, base].every((c) => typeof c === "string" && CODE.test(c)) || (base !== from && base !== to)) return null;
  const input = { from, to, base, amount: short(data.amount), rate: short(data.rate), fee: short(data.fee), feeType: data.feeType === "percent" ? "percent" : "fixed" };
  const done = exchange(input);
  if (done.error) return null;
  const hasFee = done.feeAmount[0] !== ZERO;
  const feeMoney = `${formatMoney(done.feeAmount)} ${from}`;
  return {
    kind: "exchange",
    input,
    quote: base === from ? to : from,
    base,
    rate: formatValue(parseNumber(input.rate), 10),
    amount: `${formatMoney(parseNumber(input.amount))} ${from}`,
    result: `${formatMoney(done.result)} ${to}`,
    fee: !hasFee ? "" : input.feeType === "percent" ? `${formatValue(parseNumber(input.fee))}% (${feeMoney})` : feeMoney,
    afterFee: hasFee ? `${formatMoney(done.afterFee)} ${from}` : "",
  };
}

/** The same card as plain text, for apps that don't know the card yet. */
export function calculationText(card) {
  if (card.kind === "sum") return `${card.sum} = ${card.result}`;
  return [
    `${card.amount} = ${card.result}`,
    `Rate: 1 ${card.base} = ${card.rate} ${card.quote}`,
    `Fee: ${card.fee || "none"}`,
  ].join("\n");
}

// ---------------------------------------------------- remembered rates --

const storageKey = (userId) => `datachat.calculator.${userId}`;

/** This phone's last rates per currency pair, and the last pair used. */
export function loadRates(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId))) || {};
    return { rates: saved.rates || {}, from: saved.from || "USD", to: saved.to || "ETB" };
  } catch {
    return { rates: {}, from: "USD", to: "ETB" };
  }
}

export function rememberRate(userId, { from, to, base, rate }) {
  try {
    const { rates } = loadRates(userId);
    const quote = base === from ? to : from;
    delete rates[`${quote}/${base}`]; // one deal per pair
    rates[`${base}/${quote}`] = rate;
    localStorage.setItem(storageKey(userId), JSON.stringify({ rates, from, to }));
  } catch {
    /* storage unavailable: the rate just isn't remembered */
  }
}

/** The remembered deal for a pair, whichever way round it was typed. */
export function rateFor(rates, from, to) {
  if (rates[`${from}/${to}`]) return { base: from, rate: rates[`${from}/${to}`] };
  if (rates[`${to}/${from}`]) return { base: to, rate: rates[`${to}/${from}`] };
  return { base: from, rate: "" };
}
