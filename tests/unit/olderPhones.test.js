import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

// Older Android phones (many Huawei models) have a web engine that skips CSS
// it doesn't know. These rules keep the phone layout working there.
const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("older phones", () => {
  it("builds for an old engine, so max-width rules stay readable", () => {
    expect(read("vite.config.js")).toMatch(/cssTarget: \["chrome80"/);
  });

  it.each(["src/styles.css", "src/theme.css"])("%s has no :has() and uses --dvh instead of dvh", (file) => {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/@supports \(height: 1dvh\) \{[\s\S]*?\n\}/, "");
    expect(css).not.toMatch(/:has\(|\d[dsl]vh/);
  });
});

describe("polyfills", () => {
  const saved = [[Object, "hasOwn"], [Array.prototype, "at"], [String.prototype, "replaceAll"]].map(([t, n]) => [t, n, Object.getOwnPropertyDescriptor(t, n)]);
  afterEach(() => {
    saved.forEach(([t, n, d]) => Object.defineProperty(t, n, d));
    vi.unstubAllGlobals();
  });

  it("fill in what an old engine lacks", async () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a) => real.getRandomValues(a) });
    saved.forEach(([t, n]) => delete t[n]);
    vi.resetModules();
    await import("../../src/polyfills.js");
    expect(crypto.randomUUID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([1, 2, 3].at(-1)).toBe(3);
    expect(Object.hasOwn({ a: 1 }, "a")).toBe(true);
    expect('a"b"'.replaceAll('"', '""')).toBe('a""b""');
  });
});
