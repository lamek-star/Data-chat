/**
 * The phone's Back button. Everything that can be left with Back (a page
 * after the first, an open chat, a window, the scanner, a drop-down) adds a
 * layer while it is on screen; Back closes the newest one.
 *
 * Android app: MainActivity.java calls window.datachatBack() and puts the
 * app in the background when it returns false (nothing left to close).
 * Browsers and the installed web app: each layer is one step in the
 * browser's history, so their own Back button works the same way.
 */
import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";

const layers = []; // { run, lock }: oldest first

/** Runs the newest layer. False when there is nothing to go back from. */
export function goBack() {
  // A lock screen is always in front, whatever opened after it.
  const layer = layers.find((l) => l.lock) || layers[layers.length - 1];
  if (!layer) return false;
  return layer.run() !== false;
}

/** Adds a layer; returns the function that removes it. */
export function addLayer(run, { lock = false } = {}) {
  const layer = { run, lock };
  layers.push(layer);
  scheduleSync();
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
    scheduleSync();
  };
}

/**
 * While `active`, Back calls `run` instead of leaving. `run` may return
 * false to let Back leave the app (the lock screen does).
 */
export function useBack(active, run, options) {
  const latest = useRef(run);
  latest.current = run;
  const lock = Boolean(options?.lock);
  useEffect(() => (active ? addLayer(() => latest.current(), { lock }) : undefined), [Boolean(active), lock]);
}

/** useBack for something shown in a list. */
export function BackLayer({ onBack }) {
  useBack(true, onBack);
  return null;
}

/**
 * The pages visited, newest last. Each page is kept once, so Back never
 * bounces between two of them, and Messages is always the last stop.
 */
export function visitPage(trail, page) {
  if (trail[trail.length - 1] === page) return trail;
  if (page === "home") return ["home"];
  return [...trail.filter((p) => p !== page), page];
}

// ------------------------------------------------------ browser history --

const inBrowser = typeof window !== "undefined" && typeof window.history?.pushState === "function" && !Capacitor.isNativePlatform();
const depth = () => window.history.state?.datachatBack || 0;
let scheduled = false;
let moving = 0; // our own history.go() is on its way

// Several layers can change in one update; settle once they all have.
function scheduleSync() {
  if (!inBrowser || scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    sync();
  }, 0);
}

/** Makes the number of history steps equal the number of layers. */
function sync() {
  if (moving) return;
  let now = depth();
  // One step per layer, added when it opens: browsers skip steps that were
  // not added by a tap, so they can't be topped up after a Back press.
  while (now < layers.length) window.history.pushState({ ...window.history.state, datachatBack: ++now }, "");
  if (now > layers.length) {
    moving = setTimeout(settled, 500); // in case the browser reports nothing
    window.history.go(layers.length - now);
  }
}

function settled() {
  clearTimeout(moving);
  moving = 0;
  sync();
}

if (typeof window !== "undefined") window.datachatBack = goBack;
if (inBrowser) {
  window.addEventListener("popstate", () => {
    if (moving) return settled();
    for (let extra = layers.length - depth(); extra > 0; extra--) if (!goBack()) break;
    scheduleSync();
  });
  scheduleSync(); // after a reload: drop steps left by the previous load
}
