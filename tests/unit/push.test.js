// Push notifications while DataChat is closed (shared/push.js).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminCall, adminSignIn, call, makeEnv, setRole, signIn } from "./helpers.js";
import { b64url, encryptWebPush, fromB64url, notifyUser, resetFcmToken, vapidAuthorization } from "../../shared/push.js";

const enc = new TextEncoder();
const dec = new TextDecoder();
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) (out.set(p, i), (i += p.length));
  return out;
};
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** A pretend browser: its push keys, and RFC 8291 decryption as a browser does it. */
async function makeBrowser() {
  const keys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    keys: { p256dh: b64url(pub), auth: b64url(auth) },
    async decrypt(body) {
      const salt = body.slice(0, 16);
      const idlen = body[20];
      const asPublic = body.slice(21, 21 + idlen);
      const cipher = body.slice(21 + idlen);
      const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, keys.privateKey, 256));
      const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), pub, asPublic), 32);
      const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
      const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
      const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
      const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, cipher));
      expect(plain.at(-1)).toBe(2); // last-record delimiter
      return dec.decode(plain.slice(0, -1));
    },
  };
}

async function vapidKeys() {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return {
    VAPID_PUBLIC_KEY: b64url(await crypto.subtle.exportKey("raw", keys.publicKey)),
    VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", keys.privateKey)),
    publicKey: keys.publicKey,
  };
}

describe("Web Push encryption and signing", () => {
  it("produces a payload only the browser can decrypt (RFC 8291)", async () => {
    const browser = await makeBrowser();
    const body = await encryptWebPush(browser.keys, '{"title":"Sara","body":"New message"}');
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096);
    expect(await browser.decrypt(body)).toBe('{"title":"Sara","body":"New message"}');
    // Another browser can't read it.
    await expect((await makeBrowser()).decrypt(body)).rejects.toThrow();
  });

  it("signs a VAPID token the push service can verify", async () => {
    const vapid = await vapidKeys();
    const header = await vapidAuthorization({ ...vapid, APP_URL: "https://datachat.test" }, "https://fcm.googleapis.com/fcm/send/abc");
    const [, token, k] = header.match(/^vapid t=([^,]+), k=(.+)$/);
    expect(k).toBe(vapid.VAPID_PUBLIC_KEY);
    const [h, p, s] = token.split(".");
    const claims = JSON.parse(dec.decode(fromB64url(p)));
    expect(claims).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://datachat.test" });
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, vapid.publicKey, fromB64url(s), enc.encode(`${h}.${p}`))).toBe(true);
  });
});

describe("devices", () => {
  let env, ana;
  beforeEach(async () => {
    env = makeEnv(await vapidKeys());
    ana = await signIn(env, "ana@example.test", { name: "Ana" });
  });
  const sub = (body, who = ana) => call(env, "/api/push/subscribe", { method: "POST", body, token: who.token });

  it("accept only real push services and valid keys", async () => {
    const browser = await makeBrowser();
    expect((await sub({ endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: browser.keys })).status).toBe(200);
    expect((await sub({ endpoint: "https://evil.example/collect", keys: browser.keys })).status).toBe(400);
    expect((await sub({ endpoint: "http://fcm.googleapis.com/x", keys: browser.keys })).status).toBe(400);
    expect((await sub({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "short", auth: "x" } })).status).toBe(400);
    expect((await sub({ kind: "fcm", token: "bad token!" })).status).toBe(400);
    expect((await sub({ kind: "fcm", token: "dGVzdC10b2tlbi1mb3ItZmNtOkFQQTkx" })).status).toBe(200);
    expect((await call(env, "/api/push/subscribe", { method: "POST", body: { kind: "fcm", token: "x".repeat(30) } })).status).toBe(401);
  });

  it("move a device to whoever signed in on it last, and keep at most 10 per member", async () => {
    const browser = await makeBrowser();
    const ben = await signIn(env, "ben@example.test", { name: "Ben" });
    await sub({ endpoint: "https://fcm.googleapis.com/fcm/send/shared", keys: browser.keys });
    await sub({ endpoint: "https://fcm.googleapis.com/fcm/send/shared", keys: browser.keys }, ben);
    const owner = env.DB.raw.prepare("SELECT user_id FROM push_subscriptions WHERE endpoint LIKE '%shared'").get();
    expect(owner.user_id).toBe(ben.user.id);
    for (let i = 0; i < 12; i++) await sub({ kind: "fcm", token: `device-token-number-${String(i).padStart(4, "0")}` });
    expect(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?").get(ana.user.id).n).toBe(10);
  });

  it("can be removed by their owner", async () => {
    await sub({ kind: "fcm", token: "device-token-to-remove-0001" });
    await call(env, "/api/push/unsubscribe", { method: "POST", body: { token: "device-token-to-remove-0001" }, token: ana.token });
    expect(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").get().n).toBe(0);
  });
});

describe("sending", () => {
  let env, ana, ben, browser, sent;
  // Pushes run in the background after the response; wait for one to arrive.
  const delivered = async () => {
    // Up to 5 s: encrypting the push can be slow while the whole suite runs in parallel.
    for (let i = 0; i < 500 && !sent.length; i++) await new Promise((r) => setTimeout(r, 10));
    return sent;
  };
  beforeEach(async () => {
    sent = [];
    resetFcmToken();
    env = makeEnv({ ...(await vapidKeys()), PUSH_FETCH: vi.fn(async (url, init) => (sent.push({ url, init }), new Response(null, { status: 201 }))) });
    ana = await signIn(env, "ana@example.test", { name: "Ana" });
    ben = await signIn(env, "ben@example.test", { name: "Ben" });
    browser = await makeBrowser();
    await call(env, "/api/push/subscribe", { method: "POST", body: { endpoint: "https://fcm.googleapis.com/fcm/send/ben-browser", keys: browser.keys }, token: ben.token });
  });

  it("pushes a new message to the recipient's closed browser: who wrote, never the text", async () => {
    await call(env, "/api/messages", {
      method: "POST",
      token: ana.token,
      body: { id: crypto.randomUUID(), recipientId: ben.user.id, payload: { content: "The security key is 483920" } },
    });
    await delivered();
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://fcm.googleapis.com/fcm/send/ben-browser");
    expect(sent[0].init.headers).toMatchObject({ "Content-Encoding": "aes128gcm", TTL: "86400", Urgency: "high" });
    expect(sent[0].init.headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
    const note = JSON.parse(await browser.decrypt(sent[0].init.body));
    expect(note).toMatchObject({ title: "Ana", body: "New message", url: `/?chat=${ana.user.id}` });
    expect(JSON.stringify(note)).not.toContain("483920");
  });

  it("says what kind of thing arrived, still without details", async () => {
    await call(env, "/api/messages", {
      method: "POST",
      token: ana.token,
      body: { id: crypto.randomUUID(), recipientId: ben.user.id, payload: { content: "x", transaction: { amount: 1500, securityKey: "483920" } } },
    });
    await delivered();
    const note = JSON.parse(await browser.decrypt(sent[0].init.body));
    expect(note.body).toBe("Sent you transaction details");
    expect(JSON.stringify(note)).not.toMatch(/1500|483920/);
  });

  it("forgets a browser the push service says is gone", async () => {
    await notifyUser(env, ben.user.id, { title: "t", body: "b" }, { fetchImpl: vi.fn(async () => new Response(null, { status: 410 })) });
    expect(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").get().n).toBe(0);
  });

  it("does nothing when push isn't configured, and never breaks the action", async () => {
    const plain = makeEnv();
    const a = await signIn(plain, "a@example.test");
    const b = await signIn(plain, "b@example.test");
    const r = await call(plain, "/api/messages", { method: "POST", token: a.token, body: { id: crypto.randomUUID(), recipientId: b.user.id, payload: {} } });
    expect(r.status).toBe(200);
    env.PUSH_FETCH = vi.fn(async () => {
      throw new Error("network down");
    });
    const r2 = await call(env, "/api/messages", { method: "POST", token: ana.token, body: { id: crypto.randomUUID(), recipientId: ben.user.id, payload: {} } });
    expect(r2.status).toBe(200);
  });

  it("tells a group owner about a join request", async () => {
    await call(env, "/api/communities/join", { method: "POST", token: ben.token, body: { id: "community-uae" } });
    const group = await call(env, "/api/communities", { method: "POST", token: ben.token, body: { parentId: "community-uae", name: "Ben's Group", location: "Dubai", purpose: "A test group for push notices." } });
    const { id } = await group.json();
    sent.length = 0;
    await call(env, "/api/communities/join", { method: "POST", token: ana.token, body: { id } });
    await delivered();
    expect(JSON.parse(await browser.decrypt(sent[0].init.body))).toMatchObject({ title: "New join request", body: "Ana wants to join Ben's Group" });
  });

  it("tells a member when an administrator approves their offer", async () => {
    setRole(env, "ana@example.test", "admin");
    const cookie = await adminSignIn(env, "ana@example.test");
    const { offer } = await (
      await call(env, "/api/rates/offers", {
        method: "POST",
        token: ben.token,
        body: { provider: "Ben FX", contact: "@ben", location: "Dubai", side: "Sell", fromCurrency: "AED", toCurrency: "ETB", rate: 41, min: 1, max: 9, instrument: "Cash", note: "" },
      })
    ).json();
    sent.length = 0;
    await adminCall(env, "/api/admin/offers", { method: "PATCH", cookie, body: { id: offer.id, status: "approved" } });
    await delivered();
    expect(JSON.parse(await browser.decrypt(sent[0].init.body))).toMatchObject({ title: "Your rate offer is live" });
  });
});

describe("Android app (FCM)", () => {
  it("signs in to Google with the service account and sends to the device token", async () => {
    resetFcmToken();
    const rsa = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pkcs8 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("pkcs8", rsa.privateKey))));
    const account = { project_id: "datachat-test", client_email: "push@datachat-test.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n` };
    const calls = [];
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push({ url, init });
      if (url.includes("oauth2")) return Response.json({ access_token: "ya29.test", expires_in: 3600 });
      return Response.json({ name: "projects/datachat-test/messages/1" });
    });
    const env = makeEnv({ FCM_SERVICE_ACCOUNT: JSON.stringify(account) });
    const ben = await signIn(env, "ben@example.test", { name: "Ben" });
    await call(env, "/api/push/subscribe", { method: "POST", token: ben.token, body: { kind: "fcm", token: "ben-phone-fcm-token-0001" } });
    const result = await notifyUser(env, ben.user.id, { title: "Ana", body: "New message", tag: "chat-x", url: "/?chat=x" }, { fetchImpl });
    expect(result.sent).toBe(1);
    const assertion = new URLSearchParams(calls[0].init.body).get("assertion");
    const [h, p, s] = assertion.split(".");
    expect(JSON.parse(dec.decode(fromB64url(p)))).toMatchObject({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging" });
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", rsa.publicKey, fromB64url(s), enc.encode(`${h}.${p}`))).toBe(true);
    expect(calls[1].url).toBe("https://fcm.googleapis.com/v1/projects/datachat-test/messages:send");
    expect(calls[1].init.headers.Authorization).toBe("Bearer ya29.test");
    expect(JSON.parse(calls[1].init.body).message).toMatchObject({ token: "ben-phone-fcm-token-0001", notification: { title: "Ana", body: "New message" }, android: { priority: "high" } });
    // An unregistered phone is forgotten.
    await notifyUser(env, ben.user.id, { title: "t", body: "b" }, { fetchImpl: async (url) => (url.includes("oauth2") ? Response.json({ access_token: "x" }) : new Response("{}", { status: 404 })) });
    expect(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").get().n).toBe(0);
  });
});
