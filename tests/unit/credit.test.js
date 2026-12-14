// Community credit (shared/credit.js): the owner gives credit, deliveries
// deduct it, repayments restore it, and the ledger never goes below zero.
import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, setRole, signIn } from "./helpers.js";

let env, ana, ben, cal, boss, group;
const as = (who, path, body) => call(env, path, body === undefined ? { token: who.token } : { method: "POST", body, token: who.token });
const json = (r) => r.json();
const mine = async (who) => (await json(await as(who, "/api/credit"))).lines;

beforeEach(async () => {
  env = makeEnv();
  ana = await signIn(env, "ana@example.test", { name: "Ana" }); // group owner
  ben = await signIn(env, "ben@example.test", { name: "Ben" }); // member / agent
  cal = await signIn(env, "cal@example.test", { name: "Cal" }); // outsider
  boss = await signIn(env, "boss@example.test", { name: "Boss" });
  setRole(env, "boss@example.test", "admin");
  await as(ana, "/api/communities/join", { id: "community-uae" });
  await as(ana, "/api/communities", { parentId: "community-uae", name: "Deira Agents", location: "Deira", purpose: "Cash agents working together in Deira." });
  group = (await json(await as(ana, "/api/communities"))).communities.find((c) => c.name === "Deira Agents");
  await as(ben, "/api/communities/join", { id: group.id });
  await as(ana, "/api/communities/decide", { id: group.id, userId: ben.user.id, approve: true });
});
const grant = (amount, who = ana, extra = {}) => as(who, "/api/credit/grant", { communityId: group.id, memberId: ben.user.id, currency: "AED", amount, ...extra });
const deliver = (lineId, reference, amount, who = ben, extra = {}) => as(who, "/api/credit/deliver", { lineId, reference, amount, currency: "AED", ...extra });

describe("community credit", () => {
  it("the owner gives credit; the member sees it", async () => {
    const res = await grant(5000, ana, { note: "Weekly float" });
    expect(res.status).toBe(200);
    const [line] = await mine(ben);
    expect(line).toMatchObject({ communityName: "Deira Agents", currency: "AED", available: 5000, given: 5000, delivered: 0 });
    expect(line.entries[0]).toMatchObject({ kind: "grant", amount: 5000, note: "Weekly float", by: "Ana" });
    // A second grant tops up the same credit.
    await grant(1000);
    expect((await mine(ben))[0].available).toBe(6000);
  });

  it("each delivery is deducted, and a delivery larger than what's left is refused", async () => {
    const { lineId } = await json(await grant(5000));
    expect(await json(await deliver(lineId, "TXN-1001", 1500))).toMatchObject({ deducted: 1500, available: 3500 });
    expect(await json(await deliver(lineId, "TXN-1002", 3500))).toMatchObject({ available: 0 });
    const over = await deliver(lineId, "TXN-1003", 0.01);
    expect(over.status).toBe(409);
    expect((await json(over)).error).toMatch(/Not enough credit/);
    const [line] = await mine(ben);
    expect(line).toMatchObject({ available: 0, delivered: 5000 });
    expect(line.entries.filter((e) => e.kind === "delivery")).toHaveLength(2);
  });

  it("never deducts the same transaction twice (a retry is harmless)", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-2001", 1000);
    const again = await json(await deliver(lineId, "TXN-2001", 1000));
    expect(again).toMatchObject({ duplicate: true, available: 4000 });
    expect((await mine(ben))[0].available).toBe(4000);
  });

  it("two deliveries at the same moment can't overdraw it", async () => {
    const { lineId } = await json(await grant(1000));
    const results = await Promise.all([deliver(lineId, "TXN-A", 700), deliver(lineId, "TXN-B", 700)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await mine(ben))[0].available).toBe(300);
  });

  it("repayments restore credit; undoing a delivery puts it back once", async () => {
    const { lineId } = await json(await grant(2000));
    await deliver(lineId, "TXN-3001", 1500);
    expect(await json(await as(ana, "/api/credit/repayment", { lineId, amount: 1000, note: "Cash handed back" }))).toMatchObject({ available: 1500 });
    expect(await json(await as(ben, "/api/credit/reverse", { lineId, reference: "TXN-3001" }))).toMatchObject({ available: 3000 });
    expect((await as(ben, "/api/credit/reverse", { lineId, reference: "TXN-3001" })).status).toBe(409);
    expect((await as(ben, "/api/credit/reverse", { lineId, reference: "TXN-NOPE" })).status).toBe(404);
  });

  it("only the owner (or a DataChat admin) gives credit or records repayments", async () => {
    expect((await grant(5000, ben)).status).toBe(403); // the member can't give himself credit
    expect((await grant(5000, cal)).status).toBe(403);
    expect((await grant(5000, boss)).status).toBe(200); // admin
    const [{ id: lineId }] = await mine(ben);
    expect((await as(ben, "/api/credit/repayment", { lineId, amount: 100 })).status).toBe(403);
    expect((await as(cal, `/api/credit/community?id=${group.id}`)).status).toBe(403);
    expect((await as(ben, `/api/credit/community?id=${group.id}`)).status).toBe(403);
  });

  it("credit goes only to members, and only the member can spend it", async () => {
    expect((await as(ana, "/api/credit/grant", { communityId: group.id, memberId: cal.user.id, currency: "AED", amount: 100 })).status).toBe(400);
    const { lineId } = await json(await grant(5000));
    expect((await deliver(lineId, "TXN-4001", 100, cal)).status).toBe(403);
    expect((await deliver(lineId, "TXN-4001", 100, ana)).status).toBe(403);
    expect(await mine(cal)).toEqual([]);
  });

  it("stops when the member leaves the group", async () => {
    const { lineId } = await json(await grant(5000));
    await as(ben, "/api/communities/leave", { id: group.id });
    expect((await deliver(lineId, "TXN-5001", 100)).status).toBe(403);
  });

  it("rejects bad amounts, references and currencies", async () => {
    expect((await grant(0)).status).toBe(400);
    expect((await grant(-50)).status).toBe(400);
    expect((await grant("abc")).status).toBe(400);
    expect((await grant(100, ana, { currency: "dollars" })).status).toBe(400);
    const { lineId } = await json(await grant(5000));
    expect((await deliver(lineId, "TXN 1; drop", 100)).status).toBe(400);
    expect((await deliver(lineId, "TXN-6001", 100, ben, { currency: "ETB" })).status).toBe(400); // AED credit, ETB transfer
    expect((await deliver(lineId, "TXN-6002", 1e12)).status).toBe(400);
  });

  it("shows the owner every member with their credit", async () => {
    await grant(5000);
    const { lineId } = (await mine(ben))[0] ? { lineId: (await mine(ben))[0].id } : {};
    await deliver(lineId, "TXN-7001", 1200);
    const view = await json(await as(ana, `/api/credit/community?id=${group.id}`));
    const benRow = view.members.find((m) => m.userId === ben.user.id);
    expect(benRow.lines[0]).toMatchObject({ currency: "AED", available: 3800, given: 5000, delivered: 1200 });
    expect(view.members.map((m) => m.name).sort()).toEqual(["Ana", "Ben"]);
  });

  it("works in cents: no rounding drift", async () => {
    const { lineId } = await json(await grant(100.1));
    await deliver(lineId, "TXN-8001", 33.37);
    await deliver(lineId, "TXN-8002", 33.37);
    expect((await mine(ben))[0].available).toBe(33.36);
  });
});
