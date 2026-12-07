// In-person receipt confirmation (shared/receiptOffline.js + receiptProof.js):
// the receiver's phone signs its answer offline; the server records it only
// when the signature and the question both check out.
import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, signIn } from "./helpers.js";
import { answerMessage, decodeCode, encodeCode, signatureToB64 } from "../../shared/receiptProof.js";

let env, ana, ben, cal;
const as = (who, path, body) => call(env, path, { method: "POST", body, token: who.token });

/** What the receiver's phone does: a key pair, the public half registered. */
async function phone(who, register = true) {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const keyId = `key-${crypto.randomUUID().slice(0, 12)}`;
  if (register) expect((await as(who, "/api/receipts/device-key", { keyId, jwk })).status).toBe(200);
  return { keys, keyId, jwk };
}
async function answer(device, who, question, ok = true, t = Date.now()) {
  const a = { r: question.r, a: question.a, c: question.c, n: question.n, ok, u: who.user.id, un: who.user.name, k: device.keyId, t };
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, device.keys.privateKey, new TextEncoder().encode(answerMessage(a)));
  return { ...a, sig: signatureToB64(sig) };
}
const question = (extra = {}) => ({ r: "TXN-EFTN-NVGJ", a: 1500, c: "AED", n: "n".repeat(8) + crypto.randomUUID().replace(/-/g, "").slice(0, 16), s: ana.user.id, ...extra });
const upload = (q, ans, who = ana) => as(who, "/api/receipts/offline", { reference: q.r, amount: q.a, currency: q.c, nonce: q.n, answer: ans });

beforeEach(async () => {
  env = makeEnv();
  ana = await signIn(env, "ana@example.test", { name: "Ana" });
  ben = await signIn(env, "ben@example.test", { name: "Ben" });
  cal = await signIn(env, "cal@example.test", { name: "Cal" });
});

describe("in-person receipt confirmation", () => {
  it("codes survive the round trip through a QR", () => {
    const q = question();
    expect(decodeCode("DCR1", encodeCode("DCR1", q))).toEqual(q);
    expect(decodeCode("DCR2", encodeCode("DCR1", q))).toBeNull();
    expect(decodeCode("DCR1", "DCR1:not-base64!!")).toBeNull();
  });

  it("records a genuinely signed answer for the sender, once", async () => {
    const device = await phone(ben);
    const q = question();
    const res = await upload(q, await answer(device, ben, q));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "received", verified: true });
    const sent = (await (await call(env, "/api/receipts?box=sent", { token: ana.token })).json()).receipts;
    expect(sent[0]).toMatchObject({ reference: "TXN-EFTN-NVGJ", status: "received", method: "in_person", recipientName: "Ben" });
    // Uploading the same answer again (retry after a dropped connection) is harmless.
    const again = await upload(q, await answer(device, ben, q));
    expect(await again.json()).toMatchObject({ duplicate: true, status: "received" });
    expect((await (await call(env, "/api/receipts?box=sent", { token: ana.token })).json()).receipts).toHaveLength(1);
  });

  it("records 'not received' just the same", async () => {
    const device = await phone(ben);
    const q = question();
    expect(await (await upload(q, await answer(device, ben, q, false))).json()).toMatchObject({ status: "not_received" });
  });

  it("refuses an answer the sender forged with their own key", async () => {
    await phone(ben); // Ben's real phone is registered...
    const fake = await phone(ana, false); // ...but Ana signs with a key of her own
    const q = question();
    const forged = { ...(await answer(fake, ben, q)), k: (await phone(ben)).keyId };
    const res = await upload(q, forged);
    expect(res.status).toBe(422);
    expect((await (await call(env, "/api/receipts?box=sent", { token: ana.token })).json()).receipts).toEqual([]);
  });

  it("refuses an answer that was altered, or belongs to another question", async () => {
    const device = await phone(ben);
    const q = question();
    const good = await answer(device, ben, q);
    expect((await upload(q, { ...good, ok: false })).status).toBe(422); // flipped after signing
    expect((await upload({ ...q, a: 15000 }, { ...good, a: 15000 })).status).toBe(422); // amount changed
    expect((await upload({ ...q, n: "x".repeat(24) }, good)).status).toBe(400); // other question
    // Claims another receiver: Cal has no such key, so it can't be verified and isn't recorded.
    expect((await upload(q, { ...good, u: cal.user.id })).status).toBe(409);
    expect((await (await call(env, "/api/receipts?box=sent", { token: ana.token })).json()).receipts).toEqual([]);
  });

  it("waits when the receiver's phone hasn't registered its key yet", async () => {
    const device = await phone(ben, false);
    const q = question();
    const res = await upload(q, await answer(device, ben, q));
    expect(res.status).toBe(409);
    await as(ben, "/api/receipts/device-key", { keyId: device.keyId, jwk: device.jwk });
    expect((await upload(q, await answer(device, ben, q))).status).toBe(200);
  });

  it("accepts only public keys, and only from signed-in members", async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    expect((await as(ben, "/api/receipts/device-key", { keyId: "key-private1", jwk: privateJwk })).status).toBe(400);
    expect((await as(ben, "/api/receipts/device-key", { keyId: "key-rsa00001", jwk: { kty: "RSA", n: "x", e: "AQAB" } })).status).toBe(400);
    expect((await call(env, "/api/receipts/device-key", { method: "POST", body: {} })).status).toBe(401);
  });

  it("refuses answers from the far past or the future", async () => {
    const device = await phone(ben);
    const q = question();
    expect((await upload(q, await answer(device, ben, q, true, Date.now() + 60 * 60_000))).status).toBe(400);
    expect((await upload(q, await answer(device, ben, q, true, Date.now() - 200 * 24 * 60 * 60_000))).status).toBe(400);
  });
});
