// Group chat inside communities (shared/communityChat.js): members only,
// notices for join/leave, pushes that never carry the text.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { call, makeEnv, signIn } from "./helpers.js";

let env, ana, ben, cal, pushes;
const as = (who, path, opts = {}) => call(env, path, { ...opts, token: who.token });
const json = (r) => r.json();
const send = (who, body) => as(who, "/api/communities/messages", { method: "POST", body: { id: "community-uae", messageId: crypto.randomUUID(), ...body } });
const read = async (who, id = "community-uae", since) =>
  as(who, `/api/communities/messages?id=${id}${since ? `&since=${since}` : ""}`);
const join = (who, id = "community-uae") => as(who, "/api/communities/join", { method: "POST", body: { id } });

beforeEach(async () => {
  pushes = [];
  env = makeEnv();
  ana = await signIn(env, "ana@example.test", { name: "Ana" });
  ben = await signIn(env, "ben@example.test", { name: "Ben" });
  cal = await signIn(env, "cal@example.test", { name: "Cal" });
});

describe("community group chat", () => {
  it("lets members talk, in order, with names and join notices", async () => {
    await join(ana);
    await join(ben);
    expect((await send(ana, { text: "Salam all, rates are good today" })).status).toBe(200);
    expect((await send(ben, { text: "Thanks Ana" })).status).toBe(200);
    const { messages } = await json(await read(ben));
    expect(messages.map((m) => [m.kind, m.senderName || "", m.body])).toEqual([
      ["notice", "", "Ana joined"],
      ["notice", "", "Ben joined"],
      ["text", "Ana", "Salam all, rates are good today"],
      ["text", "Ben", "Thanks Ana"],
    ]);
    // Only newer messages after a given time.
    const since = messages[2].createdAt;
    const newer = (await json(await read(ana, "community-uae", since))).messages;
    expect(newer.map((m) => m.body)).toEqual(["Thanks Ana"]);
  });

  it("keeps people outside the group out: no reading, no sending, no member list", async () => {
    await join(ana);
    await send(ana, { text: "members only" });
    expect((await read(cal)).status).toBe(403);
    expect((await send(cal, { text: "let me in" })).status).toBe(403);
    expect((await as(cal, "/api/communities/members?id=community-uae")).status).toBe(403);
    expect((await read(cal, "community-nope-missing")).status).toBe(404);
    expect((await call(env, "/api/communities/messages?id=community-uae")).status).toBe(401);
  });

  it("stops at once for someone who leaves, and says so in the chat", async () => {
    await join(ana);
    await join(ben);
    await as(ben, "/api/communities/leave", { method: "POST", body: { id: "community-uae" } });
    expect((await read(ben)).status).toBe(403);
    const bodies = (await json(await read(ana))).messages.map((m) => m.body);
    expect(bodies).toContain("Ben left");
  });

  it("lists the members, owner first", async () => {
    await join(ana);
    await as(ana, "/api/communities", { method: "POST", body: { parentId: "community-uae", name: "Deira Senders", location: "Deira", purpose: "Weekly cash handoffs in Deira." } });
    const group = (await json(await as(ana, "/api/communities"))).communities.find((c) => c.name === "Deira Senders");
    await join(ben, group.id);
    await as(ana, "/api/communities/decide", { method: "POST", body: { id: group.id, userId: ben.user.id, approve: true } });
    const { members } = await json(await as(ben, `/api/communities/members?id=${group.id}`));
    expect(members.map((m) => [m.name, m.role, m.you])).toEqual([
      ["Ana", "owner", false],
      ["Ben", "member", true],
    ]);
    const notices = (await json(await read(ben, group.id))).messages.filter((m) => m.kind === "notice").map((m) => m.body);
    expect(notices).toEqual(["Ana started Deira Senders", "Ben joined"]);
  });

  it("accepts voice notes and rejects anything else dressed up as one", async () => {
    await join(ana);
    expect((await send(ana, { voice: "data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYEC" })).status).toBe(200);
    expect((await send(ana, { voice: "data:text/html;base64,PHNjcmlwdD4=" })).status).toBe(400);
    expect((await send(ana, { voice: "javascript:alert(1)" })).status).toBe(400);
    expect((await send(ana, { voice: `data:audio/webm;base64,${"A".repeat(1_300_000)}` })).status).toBe(413);
    const last = (await json(await read(ana))).messages.at(-1);
    expect(last.kind).toBe("voice");
  });

  it("rejects empty, oversized, duplicate and too-fast messages", async () => {
    await join(ana);
    expect((await send(ana, { text: "   " })).status).toBe(400);
    expect((await send(ana, { text: "x".repeat(4001) })).status).toBe(413);
    const id = crypto.randomUUID();
    expect((await send(ana, { text: "once", messageId: id })).status).toBe(200);
    expect((await send(ana, { text: "once", messageId: id })).status).toBe(409);
    expect((await send(ana, { text: "bad id", messageId: "not-a-uuid" })).status).toBe(400);
    for (let i = 0; i < 29; i++) await send(ana, { text: `msg ${i}` });
    expect((await send(ana, { text: "one too many" })).status).toBe(429);
  });

  it("pushes to the other members: the group and who wrote, never the text", async () => {
    env.PUSH_FETCH = vi.fn();
    const spy = vi.spyOn(await import("../../shared/push.js"), "notifyLater");
    await join(ana);
    await join(ben);
    await send(ana, { text: "The pickup code is 482193" });
    const calls = spy.mock.calls.filter(([, , note]) => note?.tag === "group-community-uae");
    expect(calls.map(([, to]) => to)).toEqual([ben.user.id]);
    expect(calls[0][2]).toMatchObject({ title: "UAE Habesha Network", body: "Ana: New message" });
    expect(JSON.stringify(calls[0][2])).not.toMatch(/482193/);
    spy.mockRestore();
  });
});
