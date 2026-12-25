/**
 * A drop-down in DataChat's own look. Phones get a bottom sheet, computers a
 * list under the field; long lists (currencies, countries) get a search box.
 *
 * Use it exactly like <select>: same props, same <option> children. A real
 * <select> stays inside (hidden), so forms (name, required, defaultValue,
 * FormData) and onChange(e) with e.target.value keep working unchanged.
 * Android otherwise shows its own grey system picker for <select>.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { useBack } from "../backStack";

import { tx } from "../i18n/index.js";
const SEARCH_FROM = 9; // show a search box for this many options or more
// Only computers jump straight into the search box; on a phone that would
// pop the keyboard up over the list. Tap the search box to type.
const FINE_POINTER = () => typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

export function Select({ className = "", style, children, disabled, "aria-label": ariaLabel, ...props }) {
  const nativeRef = useRef(null);
  const triggerRef = useRef(null);
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState(null);
  useBack(open, () => setOpen(false));

  // Shown text follows the real <select>, whatever changed it.
  const syncLabel = () => {
    const el = nativeRef.current;
    const opt = el?.options[el.selectedIndex];
    setLabel(opt ? opt.textContent : "");
  };
  useLayoutEffect(syncLabel);

  const openList = () => {
    if (disabled) return;
    // Close the phone keyboard if a text field had it open.
    if (document.activeElement && document.activeElement !== triggerRef.current) document.activeElement.blur?.();
    const el = nativeRef.current;
    setOptions(
      [...el.options].map((o, i) => ({ i, value: o.value, text: o.textContent, disabled: o.disabled, selected: i === el.selectedIndex })),
    );
    setQuery("");
    const r = triggerRef.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    setPos({ left: r.left, width: r.width, top: below > 300 || below > r.top ? r.bottom + 6 : null, bottom: below > 300 || below > r.top ? null : window.innerHeight - r.top + 6 });
    setOpen(true);
  };
  const choose = (option) => {
    if (option.disabled) return;
    const el = nativeRef.current;
    // Native value setter + a real "change" event: React's onChange fires
    // and uncontrolled forms see the new value.
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    setter.call(el, option.value);
    el.selectedIndex = option.i;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    syncLabel();
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onScroll = (e) => !e.target.closest?.(".ui-select-list") && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", () => setOpen(false), { once: true });
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.text.toLowerCase().includes(q)) : options;
  const placeholder = !label || options.find((o) => o.selected)?.disabled;

  return (
    <span className={`ui-select ${className}`} style={style}>
      <button
        ref={triggerRef}
        type="button"
        className={`ui-select-trigger ${placeholder ? "placeholder" : ""}`}
        onClick={openList}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span>{label || tx("Choose…")}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {/* After the button: a wrapping <label> activates the first control, the button. */}
      <select
        ref={nativeRef}
        {...props}
        disabled={disabled}
        aria-hidden="true"
        tabIndex={-1}
        className="ui-select-native"
        onChange={(e) => {
          syncLabel();
          props.onChange?.(e);
        }}
      >
        {children}
      </select>
      {open &&
        createPortal(
          <div className="ui-select-scrim" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
            <div
              className="ui-select-list"
              role="listbox"
              aria-label={ariaLabel || tx("Choose an option")}
              style={pos ? { "--left": `${pos.left}px`, "--width": `${pos.width}px`, "--top": pos.top != null ? `${pos.top}px` : "auto", "--bottom": pos.bottom != null ? `${pos.bottom}px` : "auto" } : undefined}
            >
              <div className="ui-select-handle" aria-hidden="true" />
              {ariaLabel && <b className="ui-select-title">{ariaLabel}</b>}
              {options.length >= SEARCH_FROM && (
                <label className="ui-select-search">
                  <Search size={15} aria-hidden="true" />
                  <input autoFocus={FINE_POINTER()} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("Search")} aria-label={tx("Search options")} />
                </label>
              )}
              <div className="ui-select-options">
                {shown.map((o) => (
                  <button
                    key={o.i}
                    type="button"
                    role="option"
                    aria-selected={o.selected}
                    disabled={o.disabled}
                    className={o.selected ? "selected" : ""}
                    onClick={() => choose(o)}
                  >
                    <span>{o.text || tx("None")}</span>
                    {o.selected && <Check size={16} aria-hidden="true" />}
                  </button>
                ))}
                {!shown.length && <p className="ui-select-empty">{tx("No match")}</p>}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
