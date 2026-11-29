import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, signIn } from "./helpers.js";

// Receipt confirmations: the receiver confirms a payment arrived, seeing only
// the reference and amount, never the sender's transaction record.
describe("receipt confirmations", () => {
  let env, ana, ben, cal;
  const ask = (body, who = ana) => call(env, "/api/receipts", { method: "POST", body, token: who.token });
  const respond = (body, who = ben) => call(env, "/api/receipts/respond", { method: "POST", body, token: who.token });
  const list = async (box, who) => (await (await call(env, `/api/receipts?box=${box}`, { token: who.token })).json()).receipts;
  const request = () => ask({ recipientId: ben.user.id, reference: "TXN-1048", amount: 1250, currency: "usd" });

  beforeEach(async () => {
    env = makeEnv();
    ana = await signIn(env, "ana@example.test", { name: "Ana" });
    ben = await signIn(env, "ben@example.test", { name: "Ben" });
    cal = await signIn(env, "cal@example.test", { name: "Cal" });
  });

  it("needs a signed-in member", async () => {
    expect((await call(env, "/api/receipts", { method: "POST", body: {} })).status).toBe(401);
    expect((await call(env, "/api/receipts?box=inbox")).status).toBe(401);
  });

  it("the receiver gets only the reference and amount, in the inbox and in the chat", async () => {
    const res = await ask({
      recipientId: ben.user.id,
      reference: "TXN-1048",
      amount: 1250,
      currency: "usd",
      // Anything else the app might send is ignored, never stored.
      receiverPhone: "+251 91 234 5678",
      account: "8842",
      securityKey: "482193",
    });
    expect(res.status).toBe(200);
    const [item] = await list("inbox", ben);
    expect(item).toMatchObject({ reference: "TXN-1048", amount: 1250, currency: "USD", status: "pending", senderName: "Ana" });
    expect(Object.keys(item).sort()).toEqual(["amount", "createdAt", "currency", "id", "reference", "respondedAt", "senderId", "senderName", "status"]);
    const stored = JSON.stringify(env.DB.raw.prepare("SELECT * FROM receipt_requests").all());
    expect(stored).not.toMatch(/482193|8842|251 91/);
    // The question arrives in the chat, carrying the same summary only.
    const body = await (await call(env, "/api/messages", { token: ben.token })).json();
    const payload = (body.messages || body)[0].payload;
    expect(payload.receiptRequest).toEqual({ id: item.id, reference: "TXN-1048", amount: 1250, currency: "USD" });
    expect(JSON.stringify(payload)).not.toMatch(/482193|8842/);
  });

  it("the receiver confirms once, and the sender reads the answer back", async () => {
    await request();
    const [item] = await list("inbox", ben);
    const ok = await respond({ id: item.id, received: true, note: "Got it, thanks" });
    expect(ok.status).toBe(200);
    expect((await respond({ id: item.id, received: false })).status).toBe(409);
    const [sent] = await list("sent", ana);
    expect(sent).toMatchObject({ reference: "TXN-1048", status: "received", note: "Got it, thanks", recipientName: "Ben" });
    expect(sent.respondedAt).toBeGreaterThan(0);
  });

  it("only the person asked can answer", async () => {
    await request();
    const [item] = await list("inbox", ben);
    expect((await respond({ id: item.id, received: true }, cal)).status).toBe(404);
    expect((await respond({ id: item.id, received: true }, ana)).status).toBe(404);
    expect(await list("inbox", cal)).toEqual([]);
    expect((await list("inbox", ben))[0].status).toBe("pending");
  });

  it("'not received' is recorded for the sender", async () => {
    await request();
    const [item] = await list("inbox", ben);
    await respond({ id: item.id, received: false, note: "Only 1,000 arrived" });
    expect((await list("sent", ana))[0]).toMatchObject({ status: "not_received", note: "Only 1,000 arrived" });
  });

  it("asking again replaces the earlier question; a withdrawn one can't be answered", async () => {
    await request();
    const [first] = await list("inbox", ben);
    await request();
    const inbox = await list("inbox", ben);
    expect(inbox.map((x) => x.status).sort()).toEqual(["cancelled", "pending"]);
    expect((await respond({ id: first.id, received: true })).status).toBe(409);
    const second = inbox.find((x) => x.status === "pending");
    expect((await call(env, "/api/receipts/cancel", { method: "POST", body: { id: second.id }, token: ana.token })).status).toBe(200);
    expect((await respond({ id: second.id, received: true })).status).toBe(409);
  });

  it("rejects bad input", async () => {
    expect((await ask({ recipientId: ana.user.id, reference: "TXN-1", amount: 5, currency: "USD" })).status).toBe(400);
    expect((await ask({ recipientId: ben.user.id, reference: "TXN 1; DROP", amount: 5, currency: "USD" })).status).toBe(400);
    expect((await ask({ recipientId: ben.user.id, reference: "TXN-1", amount: -5, currency: "USD" })).status).toBe(400);
    expect((await ask({ recipientId: ben.user.id, reference: "TXN-1", amount: 5, currency: "dollars!" })).status).toBe(400);
    expect((await ask({ recipientId: crypto.randomUUID(), reference: "TXN-1", amount: 5, currency: "USD" })).status).toBe(404);
    await request();
    const [item] = await list("inbox", ben);
    expect((await respond({ id: item.id, received: "yes" })).status).toBe(400);
  });
});
