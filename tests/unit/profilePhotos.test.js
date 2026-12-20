import { describe, expect, it } from "vitest";
import { applyProfilePhotos } from "../../src/useMessaging.js";

const contacts = [
  { id: "c1", remoteUserId: "u1", name: "Saved name", profilePhoto: null },
  { id: "c2", remoteUserId: "u2", name: "Other", profilePhoto: "https://x/old.jpg" },
  { id: "c3", name: "Phone-only contact" },
];

describe("applyProfilePhotos", () => {
  it("adds, changes and removes photos from members' profiles, keeping saved names", () => {
    const next = applyProfilePhotos(contacts, [
      { id: "u1", display_name: "Their own name", avatar_url: "https://x/new.jpg" },
      { id: "u2", avatar_url: null },
    ]);
    expect(next[0]).toEqual({ ...contacts[0], profilePhoto: "https://x/new.jpg" });
    expect(next[0].name).toBe("Saved name");
    expect(next[1].profilePhoto).toBeNull();
    expect(next[2]).toBe(contacts[2]);
  });

  it("returns the same array when nothing changed, so nothing is saved", () => {
    expect(applyProfilePhotos(contacts, [{ id: "u1", avatar_url: null }, { id: "u2", avatar_url: "https://x/old.jpg" }])).toBe(contacts);
    expect(applyProfilePhotos(contacts, [])).toBe(contacts);
  });

  it("leaves a contact alone when its member's profile was not returned", () => {
    expect(applyProfilePhotos(contacts, [{ id: "someone-else", avatar_url: "https://x/a.jpg" }])).toBe(contacts);
  });
});
