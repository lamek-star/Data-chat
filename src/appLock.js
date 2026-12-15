// App lock, like WhatsApp's: when it's on, DataChat asks for the phone's
// fingerprint or face before showing anything, on opening the app and when
// coming back to it after the chosen time away.
//
// It is a lock on this device's screen, checked on the device (it also works
// with no internet). It does not replace signing in: the account and its
// session are protected by the server as before.
//
// In the Android app the phone's own fingerprint prompt is used (the
// capacitor-native-biometric plugin). In a browser, the passkey set up in
// Settings is used (WebAuthn with user verification).

import { Capacitor } from "@capacitor/core";

const KEY = "datachat.appLock";
export const LOCK_AFTER = [
  { ms: 0, label: "Immediately" },
  { ms: 60_000, label: "After 1 minute" },
  { ms: 30 * 60_000, label: "After 30 minutes" },
];

export function lockSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { on: saved.on === true, after: LOCK_AFTER.some((o) => o.ms === saved.after) ? saved.after : 60_000 };
  } catch {
    return { on: false, after: 60_000 };
  }
}

export function saveLockSettings(settings) {
  localStorage.setItem(KEY, JSON.stringify({ on: Boolean(settings.on), after: settings.after }));
  window.dispatchEvent(new CustomEvent("datachat:app-lock-changed"));
}

const nativeBiometric = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("NativeBiometric");

/** Whether this device can lock the app: { available, reason }. */
export async function lockAvailable() {
  if (nativeBiometric()) {
    const { NativeBiometric } = await import("@capgo/capacitor-native-biometric");
    const result = await NativeBiometric.isAvailable({ useFallback: false }).catch(() => ({ isAvailable: false }));
    return result.isAvailable
      ? { available: true }
      : { available: false, reason: "Add a fingerprint or face in your phone's settings first." };
  }
  const supported = typeof window !== "undefined" && window.PublicKeyCredential;
  const platform = supported && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false));
  return platform
    ? { available: true, web: true }
    : { available: false, reason: "This device has no fingerprint, face or PIN unlock." };
}

/** Asks for the fingerprint / face. Resolves on success, throws if cancelled or failed. */
export async function verifyOwner() {
  if (nativeBiometric()) {
    const { NativeBiometric } = await import("@capgo/capacitor-native-biometric");
    await NativeBiometric.verifyIdentity({
      title: "Unlock DataChat",
      subtitle: "Use your fingerprint or face",
      reason: "Unlock DataChat",
      negativeButtonText: "Cancel",
      maxAttempts: 5,
    });
    return;
  }
  // Browser: the passkey registered on this device (Settings) with user
  // verification. Only the local check matters here, so the challenge is local.
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rpId: location.hostname,
      userVerification: "required",
      timeout: 60_000,
    },
  });
  if (!credential) throw new Error("Unlock was cancelled.");
  const flags = new Uint8Array(credential.response.authenticatorData)[32];
  if (!(flags & 0x04)) throw new Error("Your fingerprint, face or PIN was not checked.");
}
