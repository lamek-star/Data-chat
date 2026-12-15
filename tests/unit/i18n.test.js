import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import am from "../../src/i18n/am.js";
import { tx, LANGUAGES } from "../../src/i18n/index.js";

const placeholders = (s) => (s.match(/\{\d+\}/g) || []).sort().join(",");

describe("language files", () => {
  it("every Amharic line keeps the placeholders of its English text", () => {
    const broken = Object.entries(am).filter(([en, t]) => placeholders(en) !== placeholders(t));
    expect(broken).toEqual([]);
  });

  it("no Amharic line is empty", () => {
    expect(Object.entries(am).filter(([, t]) => !String(t).trim())).toEqual([]);
  });

  it("every text the app shows has an Amharic line, except names and codes", () => {
    // The texts wrapped in tx("…") across the app's screens.
    const files = ["App", "Credit", "GroupChat", "NotificationsPanel", "Receipts", "SealedTransfers", "AccountPanel"]
      .map((f) => `src/${f}.jsx`)
      .concat(["PhoneInput", "QrScanner", "Select"].map((f) => `src/ui/${f}.jsx`));
    const keys = new Set();
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/tx\(("(?:[^"\\]|\\.)*")/g)) keys.add(JSON.parse(m[1]));
    const sameInEveryLanguage = new Set(["DataChat", "DATACHAT PRO", "ABCD 2345", "EUR", "GBP", "USD", "UAE", "admin.datachat.harmongt.uk", "Pro"]);
    const missing = [...keys].filter((k) => !(k in am) && !sameInEveryLanguage.has(k));
    expect(missing).toEqual([]);
  });

  it("lists English first and marks Amharic as a draft", () => {
    expect(LANGUAGES[0].code).toBe("en");
    expect(LANGUAGES.find((l) => l.code === "am")?.draft).toBe(true);
  });
});

describe("tx", () => {
  // Tests run without a saved language, so the app is in English here.
  it("fills placeholders in order and leaves untranslated text as it is", () => {
    expect(tx("Welcome, {0}", "Almaz")).toBe("Welcome, Almaz");
    expect(tx("{0} sent to {1}", "TX-1", "Dawit")).toBe("TX-1 sent to Dawit");
    expect(tx("A sentence nobody translated")).toBe("A sentence nobody translated");
  });

  it("keeps a placeholder that has no value", () => {
    expect(tx("{0} sent to {1}", "TX-1")).toBe("TX-1 sent to {1}");
  });
});
