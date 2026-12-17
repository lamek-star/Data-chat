// New-version check. Each build writes its id to /version.json and carries the
// same id inside the app (__APP_BUILD__, vite.config.js). When the live file
// shows a different id, a newer DataChat is deployed: the app asks the member
// to update. Nothing is reloaded behind their back, so a half-written message
// is never lost. The Android app loads this same site, so this covers it too.
//
// Checked shortly after start, every 30 minutes, and whenever the app comes
// back to the front or back online.

import { useEffect, useState } from "react";

const CHECK_EVERY_MS = 30 * 60 * 1000;
const FIRST_CHECK_MS = 8000;
export const CURRENT_BUILD = typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : "";

/** Reads the live build id; null when it can't be read (offline, dev server). */
export async function liveBuild(fetcher = fetch) {
  try {
    const response = await fetcher(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.build === "string" && body.build ? body.build : null;
  } catch {
    return null;
  }
}

/** True only when the live build is known and differs from this one. */
export function isNewer(live, current = CURRENT_BUILD) {
  return Boolean(live && current && live !== current);
}

/**
 * Loads the new version: refreshes the offline copy of the app page and the
 * service worker first, so the reload can't open the old saved copy.
 */
export async function applyUpdate() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.update();
    await fetch("/", { cache: "reload" });
  } catch {
    /* offline or no service worker: the reload below still tries the network */
  }
  location.reload();
}

/**
 * Watches for a newer version. Returns { available, later }: `later` hides
 * the prompt until the app next comes back to the front.
 */
export function useAppUpdate() {
  const [available, setAvailable] = useState(false);
  const [snoozed, setSnoozed] = useState(false);

  useEffect(() => {
    if (!CURRENT_BUILD || import.meta.env.DEV) return undefined;
    let stopped = false;
    const check = async () => {
      if (stopped || !navigator.onLine) return;
      if (isNewer(await liveBuild()) && !stopped) setAvailable(true);
    };
    const onFront = () => {
      if (document.visibilityState !== "visible") return;
      setSnoozed(false);
      check();
    };
    const first = setTimeout(check, FIRST_CHECK_MS);
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", onFront);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFront);
      window.removeEventListener("online", check);
    };
  }, []);

  return { available: available && !snoozed, later: () => setSnoozed(true) };
}
