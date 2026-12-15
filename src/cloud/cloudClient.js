// Client for DataChat's own API on Cloudflare (shared/api.js in the Worker).
// Replaces the Supabase client: same function names, so the app barely
// changes. Browsers authenticate with an HttpOnly session cookie; the
// Android/iOS app keeps a session token and sends it as a Bearer header.

import { derivePasswordKey } from "../lib/passwordKey.js";

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ??
  // In development the Vite /api proxy serves the API on the same origin.
  (import.meta.env.DEV ? "" : "https://datachat.harmongt.uk")
).replace(/\/$/, "");

// VITE_DATACHAT_OFFLINE=1 runs the app on browser storage only.
const offline = import.meta.env.VITE_DATACHAT_OFFLINE === "1";
export const cloudConfigured = !offline;
export const cloudConfig = { apiBase: API_BASE };

const TOKEN_KEY = "dc-session-token";
const isNative = () => Boolean(globalThis.Capacitor?.isNativePlatform?.());
const storage = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (value) => {
    try {
      value ? localStorage.setItem(TOKEN_KEY, value) : localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable: the cookie still works in browsers */
    }
  },
};

const absolute = (url) => (url && url.startsWith("/api/") ? `${API_BASE}${url}` : url);

// On a slow or flaky connection a request can hang for minutes. Give up
// after a while so the caller can retry instead of waiting forever.
const DEFAULT_TIMEOUT_MS = 20000;
const UPLOAD_TIMEOUT_MS = 90000;

async function api(path, { method = "GET", body, raw, contentType, timeoutMs } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (raw) headers["Content-Type"] = contentType;
  const token = storage.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = typeof AbortController === "undefined" ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs ?? (raw ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS)) : null;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: "include",
      signal: controller?.signal,
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch (error) {
    const timedOut = error?.name === "AbortError";
    throw Object.assign(
      new Error(timedOut ? "The connection is too slow right now. DataChat will keep trying." : "Cannot reach DataChat. Check your connection and try again."),
      { status: 0, timedOut },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || `Request failed (${response.status}).`), { status: response.status });
  return data;
}

// ------------------------------------------------------------------ auth --

let currentUser = null; // the API's view of the signed-in account
const listeners = new Set();
const emit = (event) => listeners.forEach((listener) => listener(event, currentUser ? { user: toAuthUser(currentUser) } : null));

// Shape the app expects from the old auth client.
function toAuthUser(user) {
  return {
    id: user.id,
    email: user.email,
    created_at: user.createdAt,
    user_metadata: {
      name: user.name,
      username: user.username,
      phone: user.phone,
      country: user.country,
      avatar_url: absolute(user.avatarUrl),
    },
  };
}

async function refreshUser() {
  const { user } = await api("/api/auth/session");
  currentUser = user;
  return user;
}

export async function getSession() {
  try {
    return { user: toAuthUser(await refreshUser()) };
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      return null;
    }
    throw error;
  }
}

export function onAuthStateChange(callback) {
  listeners.add(callback);
  return { unsubscribe: () => listeners.delete(callback) };
}

/** Emails an 8-digit sign-in code. Works for new and existing accounts. */
export async function requestEmailCode(email) {
  await api("/api/auth/email/start", { method: "POST", body: { email } });
}

/** Checks the code; creates the account on first sign-in from `profile`. */
export async function verifyEmailCode(email, code, profile, password) {
  // A password chosen at sign-up is stretched on this device; only the key is sent.
  const passwordKey = password ? await derivePasswordKey(email, password) : undefined;
  const result = await api("/api/auth/email/verify", {
    method: "POST",
    body: { email, code, profile, passwordKey, client: isNative() ? "native" : undefined },
  });
  return signedIn(result);
}

// The session is saved straight away, but the app is told only when the
// sign-in screen is done (announceSignIn), so a follow-up step such as
// "Set a password" isn't skipped by the app opening underneath it.
function signedIn(result) {
  if (result.token) storage.set(result.token);
  currentUser = result.user;
  if (result.user?.email) rememberEmail(result.user.email);
  return { user: toAuthUser(result.user), hasPassword: Boolean(result.user?.hasPassword) };
}

/** Tells the app the member is signed in (after any follow-up step). */
export function announceSignIn() {
  if (currentUser) emit("SIGNED_IN");
}

/** Email + password sign-in (no code). The password never leaves the device. */
export async function passwordSignIn(email, password) {
  const clean = String(email).trim().toLowerCase();
  const key = await derivePasswordKey(clean, password);
  return signedIn(await api("/api/auth/password/login", { method: "POST", body: { email: clean, key, client: isNative() ? "native" : undefined } }));
}

/** Forgot password: the emailed code proves the address, then the new password is saved. */
export async function resetPasswordWithCode(email, code, password) {
  const clean = String(email).trim().toLowerCase();
  const key = await derivePasswordKey(clean, password);
  return signedIn(await api("/api/auth/password/reset", { method: "POST", body: { email: clean, code, key, client: isNative() ? "native" : undefined } }));
}

/** Set or change the password while signed in. Other devices are signed out. */
export async function changePassword(newPassword, currentPassword) {
  const email = currentUser?.email;
  if (!email) throw new Error("Sign in again first.");
  const key = await derivePasswordKey(email, newPassword);
  const currentKey = currentPassword ? await derivePasswordKey(email, currentPassword) : undefined;
  await api("/api/auth/password/set", { method: "POST", body: { key, currentKey } });
  currentUser = { ...currentUser, hasPassword: true };
  return true;
}

export const accountHasPassword = () => Boolean(currentUser?.hasPassword);

export async function signOut() {
  try {
    await api("/api/auth/logout", { method: "POST", body: {} });
  } finally {
    storage.set(null);
    currentUser = null;
    emit("SIGNED_OUT");
  }
  return true;
}

/** Bearer token for the native app; browsers rely on the session cookie. */
export async function getAccessToken() {
  return storage.get();
}

/** Plan, role and status always come from the server. */
export async function loadEntitlement() {
  const user = await refreshUser();
  return { plan: user.plan, role: user.role, status: user.status, trial: Boolean(user.trial), proUntil: user.proUntil || null };
}

// ------------------------------------------------------------------ data --

export async function loadAppData() {
  return (await api("/api/data")).records;
}

export async function overwriteAppData(_userId, records) {
  await api("/api/data", { method: "PUT", body: { records } });
  return true;
}

// ------------------------------------------------------------- profiles --

const profileRow = (p) => (p ? { ...p, avatar_url: absolute(p.avatar_url) } : p);

/** The signed-in member's own profile (phone included: it is theirs). */
export async function upsertPublicProfile() {
  const user = currentUser || (await refreshUser());
  return {
    id: user.id,
    display_name: user.name,
    username: user.username,
    contact_code: user.contactCode,
    country: user.country,
    phone: user.phone,
    avatar_url: absolute(user.avatarUrl),
  };
}

export async function findPublicProfile({ userId, contactCode }) {
  const query = userId ? `ids=${encodeURIComponent(userId)}` : `code=${encodeURIComponent(String(contactCode || "").trim())}`;
  const { profiles } = await api(`/api/profiles?${query}`);
  return profileRow(profiles[0]) || null;
}

export async function loadPublicProfiles(userIds) {
  const ids = [...new Set(userIds || [])];
  if (!ids.length) return [];
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { profiles } = await api(`/api/profiles?ids=${ids.slice(i, i + 100).map(encodeURIComponent).join(",")}`);
    out.push(...profiles.map(profileRow));
  }
  return out;
}

// Phone photos are often several MB; shrink to 512 px JPEG before upload.
async function shrinkImage(file) {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob || file;
  } catch {
    return file;
  }
}

export async function uploadProfilePhoto(_userId, file) {
  const image = await shrinkImage(file);
  const { avatarUrl } = await api("/api/profile/photo", { method: "PUT", raw: image, contentType: image.type || "image/jpeg" });
  if (currentUser) currentUser = { ...currentUser, avatarUrl };
  return absolute(avatarUrl);
}

// -------------------------------------------------------------- messages --

let latestMessageMs = 0;
const track = (rows) => {
  for (const row of rows) latestMessageMs = Math.max(latestMessageMs, row.created_ms || 0);
  return rows;
};

export async function loadDirectMessages() {
  const all = [];
  let since = 0;
  for (;;) {
    const { messages } = await api(`/api/messages?since=${since}`);
    all.push(...messages);
    if (messages.length < 500) break;
    since = messages.at(-1).created_ms;
  }
  return track(all);
}

export async function sendDirectMessage(recipientId, message) {
  const { message: row } = await api("/api/messages", { method: "POST", body: { id: message.id, recipientId, payload: message } });
  track([row]);
  return row;
}

/** Tells the server these incoming messages have been seen (read receipts, unread counts on other devices). */
export async function markMessagesRead(ids) {
  const list = [...new Set(ids)].slice(0, 100);
  if (!list.length) return { updated: 0 };
  return api("/api/messages/read", { method: "POST", body: { ids: list } });
}

/**
 * Delivers new messages by polling every few seconds while the app is open
 * and visible. Calls callback({ new: row }) like the old realtime channel.
 */
export function subscribeToDirectMessages(callback, { visibleMs = 2500, hiddenMs = 15000, maxBackoffMs = 30000 } = {}) {
  let stopped = false;
  let timer;
  let polling = false;
  let failures = 0;
  const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
  const schedule = (ms) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, ms);
  };
  const tick = async () => {
    if (stopped || polling) return;
    polling = true;
    try {
      // Short timeout: a poll that hangs on a slow link just tries again.
      const { messages } = await api(`/api/messages?since=${latestMessageMs}`, { timeoutMs: 12000 });
      failures = 0;
      for (const row of track(messages)) callback({ new: row });
    } catch {
      failures += 1; /* offline or signed out: back off, then try again */
    } finally {
      polling = false;
    }
    const base = hidden() ? hiddenMs : visibleMs;
    schedule(failures ? Math.min(maxBackoffMs, base * 2 ** Math.min(failures, 4)) : base);
  };
  const onWake = () => {
    if (!hidden()) {
      failures = 0;
      schedule(0);
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("online", onWake);
    document.addEventListener("visibilitychange", onWake);
  }
  schedule(visibleMs);
  return {
    /** Check for new messages now (after sending, when the network returns). */
    pollNow: () => schedule(0),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      if (typeof window !== "undefined") {
        window.removeEventListener("online", onWake);
        document.removeEventListener("visibilitychange", onWake);
      }
    },
  };
}

export function unsubscribeChannel(channel) {
  channel?.stop?.();
}

// ------------------------------------------------------------------- Pro --

export async function redeemProAccessCode(code) {
  return api("/api/pro/redeem", { method: "POST", body: { code: String(code || "").trim().toUpperCase() } });
}

// ----------------------------------------------------------------- admin --
// The server re-checks the admin role on every call.

// ------------------------------------------- passkeys (fingerprint unlock) --
// The browser shows the system fingerprint / face / PIN prompt; the server
// verifies the result. Nothing biometric ever leaves the device.

export async function passkeySupport() {
  const { browserSupportsWebAuthn, platformAuthenticatorIsAvailable } = await import("@simplewebauthn/browser");
  if (!browserSupportsWebAuthn()) return { supported: false, reason: "This browser does not support fingerprint or face unlock." };
  const platform = await platformAuthenticatorIsAvailable().catch(() => false);
  return platform
    ? { supported: true }
    : { supported: false, reason: "This device has no fingerprint, face or PIN unlock set up." };
}

export async function listPasskeys() {
  return (await api("/api/passkeys")).passkeys;
}

export async function registerPasskey(deviceName) {
  const { startRegistration } = await import("@simplewebauthn/browser");
  const optionsJSON = await api("/api/passkeys/register/options", { method: "POST", body: {} });
  let response;
  try {
    response = await startRegistration({ optionsJSON });
  } catch (error) {
    throw new Error(error.name === "NotAllowedError" ? "Fingerprint setup was cancelled." : error.message);
  }
  return api("/api/passkeys/register/verify", { method: "POST", body: { response, deviceName } });
}

// The email of the last account that signed in on this device, so the
// fingerprint button can ask the phone for that account's passkey.
const LAST_EMAIL = "datachat.lastEmail";
export const rememberedEmail = () => {
  try {
    return localStorage.getItem(LAST_EMAIL) || "";
  } catch {
    return "";
  }
};
export const rememberEmail = (email) => {
  try {
    if (email) localStorage.setItem(LAST_EMAIL, String(email).trim().toLowerCase());
  } catch {
    /* private mode: nothing to remember */
  }
};

/** Sign in with fingerprint / face: the passkey set up in Settings opens a session. */
export async function passkeySignIn(email) {
  const { startAuthentication } = await import("@simplewebauthn/browser");
  const { options, challengeId } = await api("/api/auth/passkey/options", { method: "POST", body: { email: email || rememberedEmail() || undefined } });
  let response;
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch (error) {
    throw new Error(error.name === "NotAllowedError" ? "Fingerprint sign-in was cancelled." : error.message);
  }
  const result = signedIn(await api("/api/auth/passkey/login", { method: "POST", body: { challengeId, response, client: isNative() ? "native" : undefined } }));
  rememberEmail(result.user?.email);
  return result;
}

export async function removePasskey(id) {
  return api("/api/passkeys/remove", { method: "POST", body: { id } });
}

// --------------------------------------------------- sealed transfers --

/** Locks transfer details to one receiver; returns { id, code, recipientName }. */
export async function createSealedTransfer(recipientId, details) {
  return api("/api/sealed", { method: "POST", body: { recipientId, details } });
}

export async function listSealedTransfers(box = "received") {
  return (await api(`/api/sealed?box=${box === "sent" ? "sent" : "received"}`)).seals;
}

/**
 * Asks for the receiver's fingerprint and returns the transfer details.
 * Throws an error with .reason === "NO_PASSKEY" when unlock isn't set up yet.
 */
export async function openSealedTransfer(code) {
  const { startAuthentication } = await import("@simplewebauthn/browser");
  let optionsJSON;
  try {
    optionsJSON = await api("/api/sealed/open/options", { method: "POST", body: { code } });
  } catch (error) {
    if (error.status === 409) error.reason = "NO_PASSKEY";
    throw error;
  }
  let response;
  try {
    response = await startAuthentication({ optionsJSON });
  } catch (error) {
    throw new Error(error.name === "NotAllowedError" ? "Fingerprint check was cancelled." : error.message);
  }
  return api("/api/sealed/open", { method: "POST", body: { code, response } });
}

/** The link a sender's QR code holds; opening it starts the unlock. */
export const sealLink = (code) => {
  const base = API_BASE || (typeof location !== "undefined" ? location.origin : "https://datachat.harmongt.uk");
  return `${base}/?seal=${encodeURIComponent(code)}`;
};

// --------------------------------------------- safety reports & account --

/** Reports a member to the admins. The server copies the message evidence. */
export async function submitReport({ reportedId, reason, details, includeMessages }) {
  return (await api("/api/reports", { method: "POST", body: { reportedId, reason, details, includeMessages } })).report;
}

export async function listMyReports() {
  return (await api("/api/reports")).reports;
}

/** Everything DataChat holds about the signed-in member, as JSON. */
export async function exportMyAccount() {
  return api("/api/account/export");
}

/** Deletes the account for good; the member types their email to confirm. */
export async function deleteMyAccount(confirmEmail) {
  const result = await api("/api/account/delete", { method: "POST", body: { confirmEmail } });
  storage.set(null);
  currentUser = null;
  emit("SIGNED_OUT");
  return result;
}

// ------------------------------------------------- offers & communities --

/** Approved offers from everyone, plus your own (any status). */
export async function listRateOffers() {
  return (await api("/api/rates/offers")).offers;
}
/** Posts an offer; it waits for an administrator before others see it. */
export async function postRateOffer(offer) {
  return (await api("/api/rates/offers", { method: "POST", body: offer })).offer;
}
export async function withdrawRateOffer(id) {
  return api("/api/rates/offers/withdraw", { method: "POST", body: { id } });
}
export async function listCommunities() {
  return (await api("/api/communities")).communities;
}
export async function createCommunity(group) {
  return api("/api/communities", { method: "POST", body: group });
}
/** Join with an invite code; returns { status, id, name }. */
export async function joinCommunityByInvite(code) {
  return api("/api/communities/invite", { method: "POST", body: { code } });
}
/** Owner: { id, visibility?, requireApproval?, resetInvite? } */
export async function updateCommunitySettings(settings) {
  return api("/api/communities/settings", { method: "POST", body: settings });
}
/** The link that opens the invite in DataChat. */
export const communityInviteLink = (code) => {
  const base = API_BASE || (typeof location !== "undefined" ? location.origin : "https://datachat.harmongt.uk");
  return `${base}/?page=portal&join=${encodeURIComponent(code)}`;
};
export async function joinCommunity(id) {
  return api("/api/communities/join", { method: "POST", body: { id } });
}
export async function decideCommunityRequest(id, userId, approve) {
  return api("/api/communities/decide", { method: "POST", body: { id, userId, approve } });
}
export async function leaveCommunity(id) {
  return api("/api/communities/leave", { method: "POST", body: { id } });
}

// ------------------------------------------------------------------ push --

export async function getPushConfig() {
  return api("/api/push/config");
}
/** Registers this browser or phone to receive notifications while DataChat is closed. */
export async function savePushSubscription(subscription) {
  return api("/api/push/subscribe", { method: "POST", body: subscription });
}
export async function removePushSubscription(subscription) {
  return api("/api/push/unsubscribe", { method: "POST", body: subscription });
}

// ---- Receipt confirmations (shared/receipts.js) ----
/** Ask a contact to confirm they received a payment. Sends only reference and amount. */
export async function requestReceipt({ recipientId, reference, amount, currency }) {
  return api("/api/receipts", { method: "POST", body: { recipientId, reference, amount, currency } });
}
/** "sent": my requests and their answers. "inbox": requests waiting for me. */
export async function listReceipts(box = "inbox") {
  return (await api(`/api/receipts?box=${box === "sent" ? "sent" : "inbox"}`)).receipts;
}
export async function respondReceipt(id, received, note = "") {
  return api("/api/receipts/respond", { method: "POST", body: { id, received, note } });
}
export async function cancelReceipt(id) {
  return api("/api/receipts/cancel", { method: "POST", body: { id } });
}

// ---- Community group chat (shared/communityChat.js) ----
export async function listGroupMessages(id, since) {
  const q = new URLSearchParams({ id, ...(since ? { since: String(since) } : {}) });
  return (await api(`/api/communities/messages?${q}`)).messages;
}
export async function sendGroupMessage(body) {
  return (await api("/api/communities/messages", { method: "POST", body })).message;
}
export async function listGroupMembers(id) {
  return (await api(`/api/communities/members?id=${encodeURIComponent(id)}`)).members;
}

// ---- In-person receipt confirmation (shared/receiptOffline.js) ----
export async function registerReceiptKey(keyId, jwk) {
  return api("/api/receipts/device-key", { method: "POST", body: { keyId, jwk } });
}
/** Uploads a receiver's signed answer scanned offline. Throws with .status 409 while it can't be checked yet. */
export async function uploadOfflineReceipt(body) {
  return api("/api/receipts/offline", { method: "POST", body });
}

// ---- Community credit (shared/credit.js) ----
/** { lines: your limits and what you owe, receivables: what others owe you } */
export const listMyCredit = () => api("/api/credit");
export const listCreditSenders = async (currency) => (await api(`/api/credit/senders?currency=${encodeURIComponent(currency)}`)).senders;
export const getCommunityCredit = (id) => api(`/api/credit/community?id=${encodeURIComponent(id)}`);
export const grantCredit = (body) => api("/api/credit/grant", { method: "POST", body });
export const recordRepayment = (body) => api("/api/credit/repayment", { method: "POST", body });
export const deliverFromCredit = (body) => api("/api/credit/deliver", { method: "POST", body });
export const reverseCreditDelivery = (body) => api("/api/credit/reverse", { method: "POST", body });
export const getCommunityCreditEntries = (id) => api(`/api/credit/community/entries?id=${encodeURIComponent(id)}`);
export const listMyCreditEntries = async () => (await api("/api/credit/entries")).entries;
