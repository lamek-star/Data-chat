// Languages. Every sentence the app shows goes through tx("English text"):
// the English text is the key, and each language file maps it to that
// language. Anything not translated yet shows in English, so a missing line
// never breaks a screen.
//
// Placeholders: tx("{0} joined {1}", name, group) puts the values in order.
// Translators keep {0}, {1}… and may move them within the sentence.
//
// The language is chosen once at start-up (saved choice, else the phone's
// language). Changing it reloads the app, so every screen, including texts
// built when the app starts, switches together.

import am from "./am.js";
import ti from "./ti.js";
import ar from "./ar.js";

export const LANGUAGES = [
  { code: "en", name: "English", english: "English" },
  { code: "am", name: "አማርኛ", english: "Amharic", draft: true },
  { code: "ti", name: "ትግርኛ", english: "Tigrinya", draft: true },
  { code: "ar", name: "العربية", english: "Arabic", draft: true },
];
const DICTIONARIES = { am, ti, ar };
const KEY = "datachat.lang";
const RTL = new Set(["ar"]);

function pickLanguage() {
  const known = new Set(LANGUAGES.map((l) => l.code));
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && known.has(saved)) return saved;
  } catch {
    /* storage unavailable: fall through to the phone's language */
  }
  const phone = (typeof navigator !== "undefined" && (navigator.languages || [navigator.language])) || [];
  // A draft language is used only when chosen by hand, never just because
  // the phone is set to it, until a native speaker has checked it.
  const ready = new Set(LANGUAGES.filter((l) => !l.draft).map((l) => l.code));
  for (const tag of phone) {
    const code = String(tag || "").toLowerCase().split("-")[0];
    if (ready.has(code)) return code;
  }
  return "en";
}

export const language = pickLanguage();
const dictionary = DICTIONARIES[language] || {};
export const isRtl = RTL.has(language);

/** Translates an English text; {0}, {1}… are filled with the extra arguments. */
export function tx(text, ...args) {
  const value = dictionary[text] ?? text;
  return args.length ? value.replace(/\{(\d+)\}/g, (match, i) => (args[i] === undefined ? match : String(args[i]))) : value;
}

/** Saves the choice and restarts the app in that language. */
export function setLanguage(code) {
  if (!LANGUAGES.some((l) => l.code === code) || code === language) return;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* storage unavailable: nothing to remember */
  }
  location.reload();
}

/** Tells the browser the page's language and reading direction. */
export function applyDocumentLanguage() {
  document.documentElement.lang = language;
  document.documentElement.dir = isRtl ? "rtl" : "ltr";
}
