// Push notifications that reach a member while DataChat is closed.
//
//  - Browsers: Web Push (RFC 8030) with VAPID (RFC 8292) and the aes128gcm
//    payload encryption of RFC 8291, done with WebCrypto. The push service
//    (Google, Mozilla, Apple, Microsoft) can't read the payload.
//  - Android app: Firebase Cloud Messaging HTTP v1, signed with a Google
//    service account (secret FCM_SERVICE_ACCOUNT).
//
// Notifications say who wrote and what kind of thing happened, never message
// text, amounts or security keys: lock screens are visible to others.
//
// Configuration: VAPID_PUBLIC_KEY (var, base64url P-256 point),
// VAPID_PRIVATE_JWK (secret, JSON JWK), FCM_SERVICE_ACCOUNT (secret, JSON).
import { ApiError } from "./data.js";

const encoder = new TextEncoder();
const MAX_DEVICES = 10;
// Only real push services: a registered endpoint can't make the server call
// any other site.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9.-]+\.push\.apple\.com$/];

export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromB64url = (value) => {
  const s = String(value).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
};
const fromB64urlSafe = (value) => {
  try {
    return fromB64url(value);
  } catch {
    return null;
  }
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** RFC 8291 aes128gcm encryption of `payload` for one browser subscription. */
export async function encryptWebPush({ p256dh, auth }, payload, { salt = crypto.getRandomValues(new Uint8Array(16)), serverKeys } = {}) {
  const uaPublic = fromB64url(p256dh);
  const authSecret = fromB64url(auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error("Bad subscription keys");
  const keys = serverKeys || (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, keys.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(encoder.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = concat(encoder.encode(payload), new Uint8Array([2])); // last record delimiter
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  return concat(header, asPublic, cipher);
}

/** VAPID Authorization header value for the push service at `endpoint`. */
export async function vapidAuthorization(env, endpoint, now = Date.now()) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64url(
    encoder.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.APP_URL || "https://datachat.harmongt.uk" })),
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

// ------------------------------------------------------------- FCM (app) --

let fcmToken = { value: "", until: 0 };
const pemToBytes = (pem) => fromB64url(String(pem).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_"));

async function fcmAccessToken(env, fetchImpl, now) {
  if (fcmToken.value && now < fcmToken.until) return fcmToken.value;
  const account = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const key = await crypto.subtle.importKey("pkcs8", pemToBytes(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000);
  const head = b64url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(
    encoder.encode(
      JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }),
    ),
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(`${head}.${claims}`));
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${head}.${claims}.${b64url(sig)}`,
  });
  if (!response.ok) throw new Error(`FCM auth failed (${response.status})`);
  const { access_token: value, expires_in: ttl = 3600 } = await response.json();
  fcmToken = { value, until: now + (ttl - 300) * 1000 };
  return value;
}
export const resetFcmToken = () => (fcmToken = { value: "", until: 0 });

// -------------------------------------------------------------- registry --

export const pushConfig = (env) => ({
  webPush: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK),
  vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
  fcm: Boolean(env.FCM_SERVICE_ACCOUNT),
});

export async function subscribe(env, user, body = {}, now = Date.now()) {
  const kind = body.kind === "fcm" ? "fcm" : "web";
  let endpoint;
  let p256dh = "";
  let auth = "";
  if (kind === "web") {
    endpoint = String(body.endpoint || "");
    let host;
    try {
      const url = new URL(endpoint);
      if (url.protocol !== "https:") throw new Error("not https");
      host = url.hostname;
    } catch {
      throw new ApiError(400, "This browser's push address isn't valid.");
    }
    if (!PUSH_HOSTS.some((re) => re.test(host))) throw new ApiError(400, "Unsupported push service.");
    p256dh = String(body.keys?.p256dh || "");
    auth = String(body.keys?.auth || "");
    if (fromB64urlSafe(p256dh)?.length !== 65 || (fromB64urlSafe(auth)?.length || 0) < 16) throw new ApiError(400, "This browser's push keys aren't valid.");
  } else {
    endpoint = String(body.token || "");
    if (!/^[A-Za-z0-9_:.-]{20,4096}$/.test(endpoint)) throw new ApiError(400, "This device's push token isn't valid.");
  }
  if (endpoint.length > 4096) throw new ApiError(400, "Push address too long.");
  // One row per device; a device that changes hands moves to the new member.
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, kind, endpoint, p256dh, auth, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, kind = excluded.kind, p256dh = excluded.p256dh, auth = excluded.auth, last_used_at = excluded.last_used_at`,
  ).bind(crypto.randomUUID(), user.id, kind, endpoint, p256dh, auth, now, now).run();
  // Keep the newest few devices per member.
  await env.DB.prepare(
    `DELETE FROM push_subscriptions WHERE user_id = ?1 AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id = ?1 ORDER BY last_used_at DESC LIMIT ${MAX_DEVICES})`,
  ).bind(user.id).run();
  return { subscribed: true };
}

export async function unsubscribe(env, user, body = {}) {
  const endpoint = String(body.endpoint || body.token || "");
  await env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").bind(user.id, endpoint).run();
  return { unsubscribed: true };
}

// --------------------------------------------------------------- sending --

/**
 * Sends `note` ({ title, body, tag, url }) to every device of `userId`.
 * Dead subscriptions (gone, unregistered) are removed. Never throws: a push
 * failing must not break the action that triggered it.
 */
export async function notifyUser(env, userId, note, { fetchImpl = fetch, now = Date.now() } = {}) {
  const config = pushConfig(env);
  if (!env.DB || (!config.webPush && !config.fcm)) return { sent: 0 };
  let sent = 0;
  try {
    const { results } = await env.DB.prepare("SELECT * FROM push_subscriptions WHERE user_id = ?").bind(userId).all();
    const tag = String(note.tag || "datachat").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "datachat";
    const payload = JSON.stringify({ title: note.title, body: note.body, tag, url: note.url || "/" });
    await Promise.all(
      results.map(async (sub) => {
        try {
          let response;
          if (sub.kind === "web" && config.webPush) {
            response = await fetchImpl(sub.endpoint, {
              method: "POST",
              headers: {
                Authorization: await vapidAuthorization(env, sub.endpoint, now),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: "86400",
                Urgency: "high",
                Topic: tag,
              },
              body: await encryptWebPush(sub, payload),
            });
          } else if (sub.kind === "fcm" && config.fcm) {
            const account = JSON.parse(env.FCM_SERVICE_ACCOUNT);
            response = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
              method: "POST",
              headers: { Authorization: `Bearer ${await fcmAccessToken(env, fetchImpl, now)}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                message: {
                  token: sub.endpoint,
                  notification: { title: note.title, body: note.body },
                  data: { url: note.url || "/", tag },
                  android: { priority: "high", notification: { tag, channel_id: "messages" } },
                },
              }),
            });
          } else return;
          if (response.status === 404 || response.status === 410 || (sub.kind === "fcm" && response.status === 400)) {
            await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(sub.id).run();
          } else if (response.ok) sent += 1;
        } catch (error) {
          console.error("push failed", sub.kind, error.message);
        }
      }),
    );
  } catch (error) {
    console.error("push lookup failed", error.message);
  }
  return { sent };
}

/** Runs a push in the background when the platform allows it (ctx.waitUntil). */
export function notifyLater(env, userId, note) {
  const task = notifyUser(env, userId, note, env.PUSH_FETCH ? { fetchImpl: env.PUSH_FETCH } : {});
  if (typeof env.WAIT_UNTIL === "function") env.WAIT_UNTIL(task);
  return task;
}
