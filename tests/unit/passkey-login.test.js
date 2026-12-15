// Sign in with fingerprint / face: a passkey set up in Settings opens a
// session, like a password sign-in. Real passkey cryptography from a
// software authenticator (tests/unit/soft-authenticator.js).
import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, signIn } from "./helpers.js";
import { createSoftAuthenticator } from "./soft-authenticator.js";

const ORIGIN = "https://datachat.test";
const RP_ID = "datachat.test";
let env, sara, phone;
const json = (r) => r.json();
const post = (path, body, token) => call(env, path, { method: "POST", body, token });

beforeEach(async () => {
  env = makeEnv();
  sara = await signIn(env, "sara@example.test", { name: "Sara" });
  phone = await createSoftAuthenticator({ origin: ORIGIN, rpID: RP_ID });
  const options = await json(await post("/api/passkeys/register/options", {}, sara.token));
  await post("/api/passkeys/register/verify", { response: await phone.register(options), deviceName: "Sara's phone" }, sara.token);
});

async function fingerprintSignIn(device, { email, client = "native", ...answer } = {}) {
  const { options, challengeId } = await json(await post("/api/auth/passkey/options", { email }));
  const response = await device.authenticate(options, answer);
  return post("/api/auth/passkey/login", { challengeId, response, client });
}

describe("sign in with fingerprint", () => {
  it("opens a session for the account the fingerprint belongs to", async () => {
    const res = await fingerprintSignIn(phone, { email: "sara@example.test" });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.user).toMatchObject({ email: "sara@example.test" });
    expect(body.token).toBeTruthy();
    // The new session works.
    const session = await call(env, "/api/auth/session", { token: body.token });
    expect((await json(session)).user.email).toBe("sara@example.test");
  });

  it("works without the email too (the phone offers its DataChat passkey)", async () => {
    const res = await fingerprintSignIn(phone);
    expect(res.status).toBe(200);
    expect((await json(res)).user.email).toBe("sara@example.test");
  });

  it("asks the phone for that account's passkeys when the email is known", async () => {
    const { options } = await json(await post("/api/auth/passkey/options", { email: "SARA@example.test" }));
    expect(options.allowCredentials.map((c) => c.id)).toEqual([phone.id]);
    expect(options.userVerification).toBe("required");
  });

  it("gives the same answer for an unknown email (no account fishing)", async () => {
    const unknown = await json(await post("/api/auth/passkey/options", { email: "nobody@example.test" }));
    const none = await json(await post("/api/auth/passkey/options", {}));
    expect(unknown.options.allowCredentials).toEqual([]);
    expect(none.options.allowCredentials).toEqual([]);
  });

  it("refuses a fingerprint check that wasn't verified (no biometric / PIN)", async () => {
    expect((await fingerprintSignIn(phone, { userVerified: false })).status).toBe(401);
  });

  it("refuses a tampered signature and a passkey from another site", async () => {
    expect((await fingerprintSignIn(phone, { tamper: true })).status).toBe(401);
    expect((await fingerprintSignIn(phone, { origin: "https://evil.example" })).status).toBe(401);
  });

  it("refuses a device that was never set up", async () => {
    const stranger = await createSoftAuthenticator({ origin: ORIGIN, rpID: RP_ID });
    const res = await fingerprintSignIn(stranger);
    expect(res.status).toBe(401);
    expect((await json(res)).error).toMatch(/isn't set up/);
  });

  it("uses each challenge once", async () => {
    const { options, challengeId } = await json(await post("/api/auth/passkey/options", {}));
    const response = await phone.authenticate(options);
    expect((await post("/api/auth/passkey/login", { challengeId, response })).status).toBe(200);
    expect((await post("/api/auth/passkey/login", { challengeId, response })).status).toBe(400);
  });

  it("refuses a suspended account", async () => {
    env.DB.raw.prepare("UPDATE users SET status = 'suspended' WHERE email = ?").run("sara@example.test");
    expect((await fingerprintSignIn(phone)).status).toBe(403);
  });

  it("gives browsers only the secure cookie, the app the token", async () => {
    const web = await fingerprintSignIn(phone, { client: "web" });
    expect(web.headers.get("Set-Cookie")).toMatch(/HttpOnly/i);
    expect((await json(web)).token).toBeUndefined();
  });
});
