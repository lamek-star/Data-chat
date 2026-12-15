/**
 * Phone number field: the country code first (+971, +251, +291...), then
 * the member types only the rest. Digits are grouped as they type and the
 * length is limited for that country. The form still receives one field,
 * `name`, as "+251 91 234 5678".
 *
 * countryField: the name of a country <Select> in the same form ("from",
 * "to", "country"); when it changes, the code follows, unless the member
 * picked a code themselves.
 */
import React, { useEffect, useRef, useState } from "react";
import { Select } from "./Select";

import { tx } from "../i18n/index.js";
// [country name used in the app, ISO-ish label, dial code, local digits, grouping]
export const DIAL_CODES = [
  ["UAE", "UAE", "971", 9, [2, 3, 4]],
  ["Ethiopia", "Ethiopia", "251", 9, [2, 3, 4]],
  ["Eritrea", "Eritrea", "291", 7, [1, 3, 3]],
  ["Saudi Arabia", "Saudi Arabia", "966", 9, [2, 3, 4]],
  ["Qatar", "Qatar", "974", 8, [4, 4]],
  ["Kuwait", "Kuwait", "965", 8, [4, 4]],
  ["Bahrain", "Bahrain", "973", 8, [4, 4]],
  ["Oman", "Oman", "968", 8, [4, 4]],
  ["Sudan", "Sudan", "249", 9, [2, 3, 4]],
  ["Djibouti", "Djibouti", "253", 8, [2, 2, 2, 2]],
  ["Kenya", "Kenya", "254", 9, [3, 3, 3]],
  ["Egypt", "Egypt", "20", 10, [3, 3, 4]],
  ["Israel", "Israel", "972", 9, [2, 3, 4]],
  ["Turkey", "Turkey", "90", 10, [3, 3, 4]],
  ["South Africa", "South Africa", "27", 9, [2, 3, 4]],
  ["USA", "USA", "1", 10, [3, 3, 4]],
  ["Canada", "Canada", "1", 10, [3, 3, 4]],
  ["UK", "UK", "44", 10, [4, 6]],
  ["Germany", "Germany", "49", 11, [3, 4, 4]],
  ["Italy", "Italy", "39", 10, [3, 3, 4]],
  ["Netherlands", "Netherlands", "31", 9, [1, 4, 4]],
  ["Sweden", "Sweden", "46", 9, [2, 3, 4]],
  ["Norway", "Norway", "47", 8, [3, 2, 3]],
  ["Australia", "Australia", "61", 9, [1, 4, 4]],
  ["India", "India", "91", 10, [5, 5]],
  ["China", "China", "86", 11, [3, 4, 4]],
];
const byCountry = new Map(DIAL_CODES.map((c) => [c[0], c]));
const OTHER = ["Other", "Other", "", 15, [3, 3, 3, 3, 3]];

const group = (digits, sizes) => {
  const parts = [];
  let i = 0;
  for (const n of sizes) {
    if (i >= digits.length) break;
    parts.push(digits.slice(i, i + n));
    i += n;
  }
  if (i < digits.length) parts.push(digits.slice(i));
  return parts.join(" ");
};

/** Splits "+251 91 234 5678" into a known country and the local digits. */
function parse(value, fallbackCountry) {
  const raw = String(value ?? "").trim();
  if (raw.startsWith("+")) {
    const digits = raw.replace(/\D/g, "");
    // Longest matching code wins (+1 vs +12..., +97 vs +971).
    const match = [...DIAL_CODES].sort((a, b) => b[2].length - a[2].length).find((c) => digits.startsWith(c[2]));
    if (match) return { entry: byCountry.get(fallbackCountry)?.[2] === match[2] ? byCountry.get(fallbackCountry) : match, local: digits.slice(match[2].length) };
    return { entry: OTHER, local: digits };
  }
  const entry = byCountry.get(fallbackCountry) || DIAL_CODES[0];
  return { entry, local: raw.replace(/\D/g, "").replace(/^0+/, "") };
}

export function PhoneInput({ name, defaultValue = "", required, country, countryField, autoComplete = "tel", placeholder }) {
  const start = parse(defaultValue, country);
  const [entry, setEntry] = useState(start.entry);
  const [local, setLocal] = useState(start.local.slice(0, start.entry[3]));
  const picked = useRef(Boolean(defaultValue));
  const wrapRef = useRef(null);

  // Follow the form's country picker until the member chooses a code themselves.
  useEffect(() => {
    if (!countryField) return undefined;
    const form = wrapRef.current?.closest("form");
    const field = form?.elements?.namedItem(countryField);
    if (!field) return undefined;
    const follow = () => {
      if (picked.current) return;
      const next = byCountry.get(field.value);
      if (next) setEntry(next);
    };
    if (!defaultValue) follow();
    field.addEventListener("change", follow);
    return () => field.removeEventListener("change", follow);
  }, [countryField]);

  const full = entry[2] ? `+${entry[2]} ${group(local, entry[4])}`.trim() : `+${group(local, entry[4])}`;
  const complete = !entry[2] ? local.length >= 7 : local.length === entry[3];
  // The form won't submit a half-typed number; the message says what's missing.
  const inputRef = useRef(null);
  useEffect(() => {
    const missing = entry[2] ? entry[3] - local.length : 7 - local.length;
    inputRef.current?.setCustomValidity(
      local && !complete ? `Enter ${missing} more digit${missing === 1 ? "" : "s"}${entry[2] ? ` after +${entry[2]}` : ""}.` : "",
    );
  }, [local, entry, complete]);
  return (
    <span className="phone-input" ref={wrapRef}>
      <Select
        aria-label={tx("Country code")}
        value={entry[0]}
        onChange={(e) => {
          picked.current = true;
          const next = byCountry.get(e.target.value) || OTHER;
          setEntry(next);
          setLocal((d) => d.slice(0, next[3]));
        }}
      >
        {DIAL_CODES.map((c) => (
          <option key={c[0]} value={c[0]}>
            {c[1]} +{c[2]}
          </option>
        ))}
        <option value="Other">{tx("Other (type the full number)")}</option>
      </Select>
      <input
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete === "tel" ? "tel-national" : autoComplete}
        value={group(local, entry[4])}
        placeholder={placeholder || group("5".repeat(entry[3] > 9 ? 9 : entry[3]), entry[4]).replace(/5/g, "0")}
        aria-label={tx("Phone number")}
        required={required}
        ref={inputRef}
        onChange={(e) => {
          // Pasted full numbers (+251..., 00251..., 0911...) are cleaned up.
          let digits = e.target.value.replace(/\D/g, "");
          if (entry[2] && digits.startsWith(`00${entry[2]}`)) digits = digits.slice(entry[2].length + 2);
          else if (entry[2] && e.target.value.trim().startsWith("+") && digits.startsWith(entry[2])) digits = digits.slice(entry[2].length);
          digits = digits.replace(/^0+/, "");
          setLocal(digits.slice(0, entry[3]));
        }}
      />
      <input type="hidden" name={name} value={local ? full : ""} />
      {local && !complete && entry[2] && <small className="phone-hint">{entry[3] - local.length} {tx("more digit")}{entry[3] - local.length === 1 ? "" : "s"}</small>}
    </span>
  );
}
