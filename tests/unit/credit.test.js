// Community credit (shared/credit.js). A sender asks a member to deliver cash;
// the member pays with their own money, so the sender owes them. The group
// owner's limit caps what each sender may owe; repayments restore it.
import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, setRole, signIn } from "./helpers.js";

let env, ana, ben, dan, cal, boss, group;
const as = (who, path, body) => call(env, path, body === undefined ? { token: who.token } : { method: "POST", body, token: who.token });
const json = (r) => r.json();
const credit = async (who) => json(await as(who, "/api/credit"));

beforeEach(async () => {
  env = makeEnv();
  ana = await signIn(env, "ana@example.test", { name: "Ana" }); // runs the group
  ben = await signIn(env, "ben@example.test", { name: "Ben" }); // sender: asks for deliveries
  dan = await signIn(env, "dan@example.test", { name: "Dan" }); // delivers cash for Ben
  cal = await signIn(env, "cal@example.test", { name: "Cal" }); // outsider
  boss = await signIn(env, "boss@example.test", { name: "Boss" });
  setRole(env, "boss@example.test", "admin");
  await as(ana, "/api/communities/join", { id: "community-uae" });
  await as(ana, "/api/communities", { parentId: "community-uae", name: "Deira Agents", location: "Deira", purpose: "Cash agents working together in Deira." });
  group = (await json(await as(ana, "/api/communities"))).communities.find((c) => c.name === "Deira Agents");
  for (const who of [ben, dan]) {
    await as(who, "/api/communities/join", { id: group.id });
    await as(ana, "/api/communities/decide", { id: group.id, userId: who.user.id, approve: true });
  }
});
const grant = (amount, who = ana, extra = {}) => as(who, "/api/credit/grant", { communityId: group.id, memberId: ben.user.id, currency: "AED", amount, ...extra });
const deliver = (lineId, reference, amount, who = dan, extra = {}) => as(who, "/api/credit/deliver", { lineId, reference, amount, currency: "AED", ...extra });
const repay = (lineId, amount, who = dan, extra = {}) => as(who, "/api/credit/repayment", { lineId, amount, ...extra });

describe("community credit: who owes whom", () => {
  it("the owner sets Ben's limit; Ben sees it", async () => {
    expect((await grant(5000, ana, { note: "Monthly limit" })).status).toBe(200);
    const { lines } = await credit(ben);
    expect(lines[0]).toMatchObject({ communityName: "Deira Agents", currency: "AED", limit: 5000, available: 5000, owed: 0, owedTo: [] });
  });

  it("Dan delivers for Ben: charged to Ben's limit, owed to Dan", async () => {
    const { lineId } = await json(await grant(5000));
    const res = await json(await deliver(lineId, "TXN-1001", 1500));
    expect(res).toMatchObject({ deducted: 1500, available: 3500, owedToYou: 1500, senderName: "Ben" });
    // Ben's side: what he owes, and to whom.
    const { lines } = await credit(ben);
    expect(lines[0]).toMatchObject({ available: 3500, owed: 1500, owedTo: [{ name: "Dan", amount: 1500 }] });
    // Dan's side: what is owed to him.
    const { receivables } = await credit(dan);
    expect(receivables[0]).toMatchObject({ memberName: "Ben", communityName: "Deira Agents", currency: "AED", owed: 1500 });
    expect(receivables[0].entries[0]).toMatchObject({ kind: "delivery", amount: -1500, reference: "TXN-1001" });
  });

  it("a delivery bigger than Ben's available credit is refused, and nothing is written", async () => {
    const { lineId } = await json(await grant(2000));
    await deliver(lineId, "TXN-2001", 1500);
    const over = await deliver(lineId, "TXN-2002", 600);
    expect(over.status).toBe(409);
    expect((await json(over)).error).toMatch(/Ben has AED 500 available/);
    expect((await credit(ben)).lines[0]).toMatchObject({ available: 500, owed: 1500 });
  });

  it("one transaction is charged once; two at the same moment can't overspend", async () => {
    const { lineId } = await json(await grant(1000));
    await deliver(lineId, "TXN-3001", 400);
    expect(await json(await deliver(lineId, "TXN-3001", 400))).toMatchObject({ duplicate: true, available: 600 });
    const both = await Promise.all([deliver(lineId, "TXN-A", 500), deliver(lineId, "TXN-B", 500)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await credit(ben)).lines[0].available).toBe(100);
  });

  it("you can't deliver on your own credit, and outsiders can't deliver at all", async () => {
    const { lineId } = await json(await grant(1000));
    expect((await deliver(lineId, "TXN-4001", 100, ben)).status).toBe(400);
    expect((await deliver(lineId, "TXN-4002", 100, cal)).status).toBe(403);
  });

  it("Dan records Ben's repayment: Ben's credit comes back; never more than owed", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-5001", 1500);
    expect((await repay(lineId, 2000)).status).toBe(409); // more than owed
    expect(await json(await repay(lineId, 1000, dan, { note: "Cash handed back" }))).toMatchObject({ owed: 500, available: 4500 });
    expect((await credit(dan)).receivables[0].owed).toBe(500);
    await repay(lineId, 500);
    expect((await credit(ben)).lines[0]).toMatchObject({ available: 5000, owed: 0, owedTo: [] });
    expect((await credit(dan)).receivables[0].owed).toBe(0);
  });

  it("only the one owed (or the owner, naming them) records a repayment", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-6001", 1000);
    expect((await repay(lineId, 100, ben)).status).toBe(409); // Ben owes nothing to himself
    expect((await repay(lineId, 100, cal, { creditorId: dan.user.id })).status).toBe(403);
    expect((await repay(lineId, 100, ana, { creditorId: dan.user.id })).status).toBe(200); // owner on Dan's behalf
    expect((await credit(dan)).receivables[0].owed).toBe(900);
  });

  it("debts are kept per person: two members deliver for Ben", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-7001", 1000, dan);
    await deliver(lineId, "TXN-7002", 700, ana); // the owner can deliver too
    const { lines } = await credit(ben);
    expect(lines[0].owedTo.map((d) => [d.name, d.amount])).toEqual([["Dan", 1000], ["Ana", 700]]);
    await repay(lineId, 1000, dan);
    expect((await credit(ben)).lines[0].owedTo).toEqual([{ userId: ana.user.id, name: "Ana", amount: 700 }]);
  });

  it("only the one who delivered (or the owner) can undo it, once", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-8001", 1500);
    expect((await as(ben, "/api/credit/reverse", { lineId, reference: "TXN-8001" })).status).toBe(403);
    expect(await json(await as(dan, "/api/credit/reverse", { lineId, reference: "TXN-8001" }))).toMatchObject({ available: 5000 });
    expect((await as(dan, "/api/credit/reverse", { lineId, reference: "TXN-8001" })).status).toBe(409);
    expect((await credit(dan)).receivables[0].owed).toBe(0);
  });

  it("only the owner (or a DataChat admin) sets limits and sees the report", async () => {
    expect((await grant(5000, ben)).status).toBe(403);
    expect((await grant(5000, dan)).status).toBe(403);
    expect((await grant(5000, boss)).status).toBe(200);
    expect((await as(dan, `/api/credit/community?id=${group.id}`)).status).toBe(403);
    expect((await as(ana, "/api/credit/grant", { communityId: group.id, memberId: cal.user.id, currency: "AED", amount: 100 })).status).toBe(400);
  });

  it("the report shows each member's limit, what they owe and to whom, with totals", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-9001", 1200);
    const report = await json(await as(ana, `/api/credit/community?id=${group.id}`));
    const benRow = report.members.find((m) => m.userId === ben.user.id);
    expect(benRow.lines[0]).toMatchObject({ limit: 5000, owed: 1200, available: 3800, owedTo: [{ name: "Dan", amount: 1200 }] });
    expect(report.totals).toEqual([{ currency: "AED", limit: 5000, owed: 1200, available: 3800 }]);
  });

  it("lists who you can deliver for: other members with credit in that currency", async () => {
    await grant(5000);
    const senders = (await json(await as(dan, "/api/credit/senders?currency=AED"))).senders;
    expect(senders).toEqual([expect.objectContaining({ memberName: "Ben", communityName: "Deira Agents", available: 5000 })]);
    expect((await json(await as(ben, "/api/credit/senders?currency=AED"))).senders).toEqual([]); // not himself
    expect((await json(await as(cal, "/api/credit/senders?currency=AED"))).senders).toEqual([]); // not a member
    expect((await json(await as(dan, "/api/credit/senders?currency=ETB"))).senders).toEqual([]);
  });

  it("stops when the sender leaves the group", async () => {
    const { lineId } = await json(await grant(5000));
    await as(ben, "/api/communities/leave", { id: group.id });
    expect((await deliver(lineId, "TXN-10001", 100)).status).toBe(409);
  });

  it("exports every entry for the owner, with undone deliveries marked", async () => {
    const { lineId } = await json(await grant(5000, ana, { note: "Limit" }));
    await deliver(lineId, "TXN-E1", 1500, dan, { note: "Cash at Bole" });
    await deliver(lineId, "TXN-E2", 400, ana);
    await repay(lineId, 500, dan);
    await as(ana, "/api/credit/reverse", { lineId, reference: "TXN-E2" });
    const res = await json(await as(ana, `/api/credit/community/entries?id=${group.id}`));
    expect(res.community.name).toBe("Deira Agents");
    expect(res.entries.map((e) => [e.kind, e.sender, e.deliveredBy, e.reference, e.amount, e.undone])).toEqual([
      ["grant", "Ben", "", "", 5000, false],
      ["delivery", "Ben", "Dan", "TXN-E1", -1500, false],
      ["delivery", "Ben", "Ana", "TXN-E2", -400, true],
      ["repayment", "Ben", "Dan", "", 500, false],
      ["reversal", "Ben", "Ana", "TXN-E2", 400, false],
    ]);
    expect(res.entries[1]).toMatchObject({ community: "Deira Agents", currency: "AED", note: "Cash at Bole", recordedBy: "Dan" });
    // Only the owner (or an admin) exports the whole community.
    expect((await as(dan, `/api/credit/community/entries?id=${group.id}`)).status).toBe(403);
    expect((await as(cal, `/api/credit/community/entries?id=${group.id}`)).status).toBe(403);
    expect((await as(boss, `/api/credit/community/entries?id=${group.id}`)).status).toBe(200);
  });

  it("each member exports only their own entries: made for them, or by them", async () => {
    const { lineId } = await json(await grant(5000));
    await deliver(lineId, "TXN-M1", 1000, dan);
    await deliver(lineId, "TXN-M2", 300, ana);
    const benRows = (await json(await as(ben, "/api/credit/entries"))).entries;
    expect(benRows.map((e) => [e.kind, e.reference, e.side])).toEqual([["grant", "", "for me"], ["delivery", "TXN-M1", "for me"], ["delivery", "TXN-M2", "for me"]]);
    const danRows = (await json(await as(dan, "/api/credit/entries"))).entries;
    expect(danRows.map((e) => [e.kind, e.reference, e.sender, e.side])).toEqual([["delivery", "TXN-M1", "Ben", "by me"]]); // not Ana's delivery
    expect((await json(await as(cal, "/api/credit/entries"))).entries).toEqual([]);
  });

  it("never shows a debt to yourself (deliveries made under the old rules)", async () => {
    const { lineId } = await json(await grant(5000));
    // An old-style entry: Ben spent his own credit, recorded with himself as creditor.
    env.DB.raw
      .prepare("INSERT INTO credit_entries (id, line_id, kind, amount_minor, reference, created_by, creditor_id, created_at) VALUES (?, ?, 'delivery', -100000, 'OLD-1', ?, ?, ?)")
      .run(crypto.randomUUID(), lineId, ben.user.id, ben.user.id, Date.now());
    const mine = await credit(ben);
    expect(mine.lines[0].owedTo).toEqual([]);
    expect(mine.receivables).toEqual([]);
  });

  it("rejects bad amounts and mismatched currencies; works in cents", async () => {
    expect((await grant(0)).status).toBe(400);
    expect((await grant("abc")).status).toBe(400);
    const { lineId } = await json(await grant(100.1));
    expect((await deliver(lineId, "TXN-11001", 10, dan, { currency: "ETB" })).status).toBe(400);
    await deliver(lineId, "TXN-11002", 33.37);
    await deliver(lineId, "TXN-11003", 33.37);
    expect((await credit(ben)).lines[0].available).toBe(33.36);
  });
});
