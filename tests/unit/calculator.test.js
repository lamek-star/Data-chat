import { describe, expect, it } from "vitest";
import { calculationText, evaluate, exchange, formatMoney, formatValue, isSum, parseNumber, pressKey, rateFor, readCalculation, showExpression, sumLines } from "../../src/lib/calculator.js";

const type = (keys) => keys.split(" ").reduce(pressKey, "");
const answer = (sum) => { const r = evaluate(sum); return r.error || formatValue(r.value); };
const number = (text) => { const v = parseNumber(text); return v && formatValue(v, 10); };

describe("sums", () => {
  it.each([
    ["0.1+0.2", "0.3"], ["1250×3", "3,750"], ["2+3×4", "14"], ["10÷4−1", "1.5"], ["10÷3", "3.33333333"],
    ["200+10%", "220"], ["200−10%", "180"], ["200×10%", "20"], ["50%", "0.5"], ["100+50+10%", "165"],
    ["−5+2", "−3"], ["2−5", "−3"], ["5+", "5"], ["999999999999999+0", "999,999,999,999,999"],
    ["5÷0", "zero"], ["5÷0%", "zero"], ["999999999999999×10", "large"], ["", "invalid"], ["1.2.3+1", "invalid"], ["1+alert", "invalid"],
  ])("%s = %s", (sum, expected) => expect(answer(sum)).toBe(expected));

  it("builds a sensible sum from any key order", () => {
    expect(type("1 2 5 0 × 3")).toBe("1250×3");
    expect(type("0 0 5")).toBe("5");
    expect(type("× + 5 + × 2")).toBe("5×2");
    expect(type("− + −")).toBe("−");
    expect(type(". 5 . 2 + .")).toBe("0.52+0.");
    expect(type("5 % 7")).toBe("5%");
    expect(type("1 2 back")).toBe("1");
    expect(type("1 2 clear")).toBe("");
  });

  it("knows a sum from a lone number, and shows it with separators", () => {
    expect(["5", "−5", "5+", ""].map(isSum)).toEqual([false, false, false, false]);
    expect(["5+1", "50%", "5+0.5"].map(isSum)).toEqual([true, true, true]);
    expect(showExpression("−1250.50×3")).toBe("−1,250.50 × 3");
  });
});

describe("a sum written downwards", () => {
  const lines = (sum) => sumLines(sum).map((l) => `${l.operator} ${l.text}`.trim());
  it("gives every number its own line", () => {
    expect(lines("1250+300−50")).toEqual(["1,250", "+ 300", "− 50"]);
    expect(lines("−1250×3÷2")).toEqual(["−1,250", "× 3", "÷ 2"]);
    expect(lines("200+10%")).toEqual(["200", "+ 10%"]);
    expect(lines("5+")).toEqual(["5", "+"]);
    expect(lines("7")).toEqual(["7"]);
  });
  it("keeps × and ÷ with their number when there is + or − too", () => {
    expect(lines("100+50×2")).toEqual(["100", "+ 50 × 2"]);
    expect(lines("−4×2+1")).toEqual(["−4 × 2", "+ 1"]);
  });
});

describe("typed numbers", () => {
  it.each([["1,250.50", "1,250.5"], ["0,5", "0.5"], ["12,5", "12.5"], ["1,250", "1,250"], ["1,250,000", "1,250,000"], ["٢٠٠٫٥", "200.5"], [" 20 000 ", "20,000"], [".5", "0.5"]])("reads %s", (text, expected) => expect(number(text)).toBe(expected));
  it.each(["", "-5", "1e9", "1.2.3", "abc", ".", ",", "1234567890123456"])("refuses %j", (text) => expect(parseNumber(text)).toBeNull());
});

describe("exchange", () => {
  const deal = { from: "USD", to: "ETB", base: "USD", rate: "150", amount: "200" };
  const result = (change) => { const r = exchange({ ...deal, ...change }); return r.error || formatMoney(r.result); };

  it("uses the member's rate, both ways round", () => {
    expect(result({})).toBe("30,000");
    expect(result({ from: "ETB", to: "USD", amount: "30000" })).toBe("200");
    expect(result({ from: "ETB", to: "USD", amount: "100" })).toBe("0.67");
    expect(result({ amount: "0.07", rate: "1.1" })).toBe("0.08");
  });

  it("takes the fee off before converting", () => {
    expect(result({ fee: "5" })).toBe("29,250");
    expect(result({ fee: "2.5", feeType: "percent" })).toBe("29,250");
  });

  it("says what is wrong", () => {
    expect(result({ rate: "" })).toBe("incomplete");
    expect(result({ rate: "0" })).toBe("incomplete");
    expect(result({ fee: "200" })).toBe("feeTooBig");
    expect(result({ fee: "x" })).toBe("fee");
    expect(result({ to: "USD" })).toBe("same");
    expect(result({ amount: "999999999999999" })).toBe("large");
  });

  it("never shows a real amount as 0", () => expect(formatMoney(exchange({ ...deal, from: "ETB", to: "USD", amount: "1", rate: "15000" }).result)).toBe("0.00006667"));

  it("finds the remembered rate whichever way the pair is picked", () => {
    expect(rateFor({ "USD/ETB": "150" }, "ETB", "USD")).toEqual({ base: "USD", rate: "150" });
    expect(rateFor({}, "ETB", "USD")).toEqual({ base: "ETB", rate: "" });
  });
});

describe("cards", () => {
  const data = { kind: "exchange", amount: "200", from: "USD", to: "ETB", base: "USD", rate: "150", fee: "2", feeType: "percent" };

  it("works the answer out itself and ignores one in the message", () => {
    const card = readCalculation({ ...data, result: "9,999,999 ETB" });
    expect(card).toMatchObject({ amount: "200 USD", result: "29,400 ETB", fee: "2% (4 USD)", afterFee: "196 USD" });
    expect(calculationText(card)).toBe("200 USD = 29,400 ETB\nRate: 1 USD = 150 ETB\nFee: 2% (4 USD)");
    expect(calculationText(readCalculation({ kind: "sum", expression: "1250×3", result: "1" }))).toBe("1,250 × 3 = 3,750");
  });

  it.each([null, "x", {}, { kind: "sum" }, { kind: "sum", expression: "5÷0" }, { kind: "sum", expression: "1+".repeat(40) }, { ...data, from: "<b>" }, { ...data, base: "EUR" }, { ...data, rate: 150 }, { ...data, amount: "9".repeat(50) }])("refuses bad data %#", (bad) => expect(readCalculation(bad)).toBeNull());
});
