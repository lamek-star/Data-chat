// Public and private groups, invite codes and the "approve new members"
// switch (shared/community.js).
import { beforeEach, describe, expect, it } from "vitest";
import { call, makeEnv, setRole, signIn } from "./helpers.js";

let env, ana, ben, cal, boss;
const as = (who, path, body) => call(env, path, body === undefined ? { token: who.token } : { method: "POST", body, token: who.token });
const json = (r) => r.json();
const list = async (who) => (await json(await as(who, "/api/communities"))).communities;
const find = async (who, name) => (await list(who)).find((c) => c.name === name);

beforeEach(async () => {
  env = makeEnv();
  ana = await signIn(env, "ana@example.test", { name: "Ana" });
  ben = await signIn(env, "ben@example.test", { name: "Ben" });
  cal = await signIn(env, "cal@example.test", { name: "Cal" });
  boss = await signIn(env, "boss@example.test", { name: "Boss" });
  setRole(env, "boss@example.test", "admin");
  await as(ana, "/api/communities/join", { id: "community-uae" });
});
const create = (extra) =>
  as(ana, "/api/communities", { parentId: "community-uae", name: "Family Circle", location: "Dubai", purpose: "Family members who send money home.", ...extra });

describe("private groups", () => {
  it("are hidden from people who aren't in them", async () => {
    const res = await json(await create({ visibility: "private" }));
    expect(res.inviteCode).toMatch(/^[A-HJ-KM-NP-Z2-9]{8}$/);
    expect(await find(ben, "Family Circle")).toBeUndefined();
    expect(await find(cal, "Family Circle")).toBeUndefined();
    // The owner sees it, with its invite code; an admin sees it too.
    expect(await find(ana, "Family Circle")).toMatchObject({ visibility: "private", inviteCode: res.inviteCode, myRole: "owner" });
    expect((await find(boss, "Family Circle")).visibility).toBe("private");
  });

  it("can't be joined by id: same answer as a group that doesn't exist", async () => {
    const { id } = await json(await create({ visibility: "private" }));
    const res = await as(ben, "/api/communities/join", { id });
    expect(res.status).toBe(404);
    expect((await json(res)).error).toBe("Community not found.");
  });

  it("are joined with the invite code (typed in any case, with spaces), then the owner approves", async () => {
    const { inviteCode } = await json(await create({ visibility: "private" }));
    const typed = `${inviteCode.slice(0, 4).toLowerCase()} ${inviteCode.slice(4)}`;
    expect(await json(await as(ben, "/api/communities/invite", { code: typed }))).toMatchObject({ status: "pending", name: "Family Circle" });
    // Ben now sees it (his request is waiting); Cal still doesn't.
    expect((await find(ben, "Family Circle")).myRequest).toBe("pending");
    expect(await find(cal, "Family Circle")).toBeUndefined();
    const group = await find(ana, "Family Circle");
    await as(ana, "/api/communities/decide", { id: group.id, userId: ben.user.id, approve: true });
    expect((await find(ben, "Family Circle")).myRole).toBe("member");
    // Members don't get the invite code; only the owner does.
    expect((await find(ben, "Family Circle")).inviteCode).toBeNull();
  });

  it("refuses wrong and malformed codes", async () => {
    await create({ visibility: "private" });
    expect((await as(ben, "/api/communities/invite", { code: "ZZZZZZZZ" })).status).toBe(404);
    expect((await as(ben, "/api/communities/invite", { code: "abc" })).status).toBe(400);
  });

  it("a new invite code stops the old one working", async () => {
    const { id, inviteCode } = await json(await create({ visibility: "private" }));
    const reset = await json(await as(ana, "/api/communities/settings", { id, resetInvite: true }));
    expect(reset.inviteCode).not.toBe(inviteCode);
    expect((await as(ben, "/api/communities/invite", { code: inviteCode })).status).toBe(404);
    expect((await as(ben, "/api/communities/invite", { code: reset.inviteCode })).status).toBe(200);
  });
});

describe("public groups and the approval switch", () => {
  it("public with approval: listed, joining waits for the owner (as before)", async () => {
    await create({});
    const group = await find(ben, "Family Circle");
    expect(group).toMatchObject({ visibility: "public", requireApproval: true, inviteCode: null });
    expect(await json(await as(ben, "/api/communities/join", { id: group.id }))).toEqual({ status: "pending" });
  });

  it("public without approval: anyone joins at once", async () => {
    await create({ requireApproval: false });
    const group = await find(ben, "Family Circle");
    expect(await json(await as(ben, "/api/communities/join", { id: group.id }))).toEqual({ status: "member" });
    expect((await find(ben, "Family Circle")).myRole).toBe("member");
  });

  it("private without approval: the invite code lets people straight in", async () => {
    const { inviteCode } = await json(await create({ visibility: "private", requireApproval: false }));
    expect(await json(await as(ben, "/api/communities/invite", { code: inviteCode }))).toMatchObject({ status: "member" });
  });

  it("only the owner (or an admin) changes the settings; going private creates a code", async () => {
    const { id } = await json(await create({}));
    expect((await as(ben, "/api/communities/settings", { id, visibility: "private" })).status).toBe(403);
    const changed = await json(await as(ana, "/api/communities/settings", { id, visibility: "private", requireApproval: false }));
    expect(changed).toMatchObject({ visibility: "private", requireApproval: false });
    expect(changed.inviteCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(await find(cal, "Family Circle")).toBeUndefined();
    expect((await as(boss, "/api/communities/settings", { id, visibility: "public" })).status).toBe(200);
    expect(await find(cal, "Family Circle")).toBeDefined();
  });

  it("the communities run by DataChat stay open: join at once", async () => {
    expect(await json(await as(ben, "/api/communities/join", { id: "community-uae" }))).toEqual({ status: "member" });
  });
});
