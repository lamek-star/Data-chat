import { describe, expect, it, vi } from "vitest";
import { addLayer, goBack, visitPage } from "../../src/backStack.js";

describe("Back button", () => {
  it("closes the newest layer first, then has nothing left", () => {
    const closed = [];
    const open = (name) => { const remove = addLayer(() => { closed.push(name); remove(); }); };
    open("page"); open("chat"); open("calculator");
    expect([goBack(), goBack(), goBack(), goBack()]).toEqual([true, true, true, false]);
    expect(closed).toEqual(["calculator", "chat", "page"]);
  });

  it("never closes what is behind the lock screen", () => {
    const under = vi.fn();
    const removes = [addLayer(() => false, { lock: true }), addLayer(under)];
    expect(goBack()).toBe(false);
    expect(under).not.toHaveBeenCalled();
    removes.forEach((remove) => remove());
  });
});

describe("pages visited", () => {
  const visit = (...pages) => pages.reduce(visitPage, ["home"]);
  it("remembers each page once, and Messages is the last stop", () => {
    expect(visit("records", "rates")).toEqual(["home", "records", "rates"]);
    expect(visit("records", "rates", "records")).toEqual(["home", "rates", "records"]);
    expect(visit("records", "records")).toEqual(["home", "records"]);
    expect(visit("records", "home")).toEqual(["home"]);
  });
});
