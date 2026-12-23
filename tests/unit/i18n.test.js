import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import am from "../../src/i18n/am.js";
import ti from "../../src/i18n/ti.js";
import ar from "../../src/i18n/ar.js";
import { tx, LANGUAGES } from "../../src/i18n/index.js";

const FILES = { am, ti, ar };

const placeholders = (s) => (s.match(/\{\d+\}/g) || []).sort().join(",");

describe.each(Object.entries(FILES))("language file %s", (code, dict) => {
  it("every line keeps the placeholders of its English text", () => {
    const broken = Object.entries(dict).filter(([en, t]) => placeholders(en) !== placeholders(t));
    expect(broken).toEqual([]);
  });

  it("no line is empty", () => {
    expect(Object.entries(dict).filter(([, t]) => !String(t).trim())).toEqual([]);
  });

  it("every text the app shows has a line, except names and codes", () => {
    // The texts wrapped in tx("…") across the app's screens.
    const files = ["App", "Credit", "GroupChat", "NotificationsPanel", "Receipts", "SealedTransfers", "AccountPanel", "UpdatePrompt", "Calculator"]
      .map((f) => `src/${f}.jsx`)
      .concat(["PhoneInput", "QrScanner", "Select"].map((f) => `src/ui/${f}.jsx`));
    const keys = new Set();
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/tx\(("(?:[^"\\]|\\.)*")/g)) keys.add(JSON.parse(m[1]));
    const sameInEveryLanguage = new Set(["DataChat", "DATACHAT PRO", "ABCD 2345", "EUR", "GBP", "USD", "UAE", "admin.datachat.harmongt.uk", "Pro"]);
    const missing = [...keys].filter((k) => !(k in dict) && !sameInEveryLanguage.has(k));
    expect(missing).toEqual([]);
  });
});

describe("language list", () => {
  it("lists English first and marks every translation as a draft until reviewed", () => {
    expect(LANGUAGES[0].code).toBe("en");
    for (const code of Object.keys(FILES)) expect(LANGUAGES.find((l) => l.code === code)?.draft).toBe(true);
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
