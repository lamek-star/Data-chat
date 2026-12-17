import { describe, it, expect } from "vitest";
import { isNewer, liveBuild } from "../../src/appUpdate.js";

const reply = (status, body) => async () => ({ ok: status === 200, json: async () => body });

describe("update check", () => {
  it("offers an update only when the live build is known and different", () => {
    expect(isNewer("1.1.0+b", "1.1.0+a")).toBe(true);
    expect(isNewer("1.1.0+a", "1.1.0+a")).toBe(false);
    expect(isNewer(null, "1.1.0+a")).toBe(false);
    expect(isNewer("1.1.0+b", "")).toBe(false);
  });

  it("reads the build id from version.json", async () => {
    expect(await liveBuild(reply(200, { version: "1.1.0", build: "1.1.0+x" }))).toBe("1.1.0+x");
  });

  it("treats a missing, broken or unreachable file as no update", async () => {
    expect(await liveBuild(reply(404, null))).toBe(null);
    expect(await liveBuild(reply(200, { version: "1.1.0" }))).toBe(null);
    expect(await liveBuild(async () => { throw new TypeError("offline"); })).toBe(null);
  });
});
