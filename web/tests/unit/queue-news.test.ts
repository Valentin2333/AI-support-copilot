import { describe, expect, it } from "vitest";
import { insertInPageOrder, newTicketsSentence, servedAt, sortPolled } from "@/lib/queue-news";

const LOADED = Date.parse("2026-12-14T10:00:00Z");
const before = "2026-12-14T09:59:00Z";
const after = "2026-12-14T10:00:05Z";
const ticket = (id: string, received_at = before) => ({ id, received_at });
const ids = (items: { id: string }[]) => items.map((item) => item.id);

function poll(
  page: ReturnType<typeof ticket>[],
  state: { listed?: string[]; seen?: string[]; touched?: string[] } = {},
) {
  return sortPolled(page, {
    listed: state.listed ?? [],
    seen: new Set(state.seen ?? []),
    touched: new Set(state.touched ?? []),
    loadedAt: LOADED,
  });
}

describe("what the queue counts as new", () => {
  it("a genuinely new ticket, received after the list loaded, is announced", () => {
    const result = poll([ticket("new", after), ticket("a"), ticket("b")], {
      listed: ["a", "b"],
      seen: ["a", "b"],
    });
    expect(ids(result.fresh)).toEqual(["new"]);
    expect(result.quiet).toEqual([]);
  });

  it("a ticket touched by this page while absent, entering the view, is inserted and not announced", () => {
    const result = poll([ticket("a"), ticket("own", after), ticket("b")], {
      listed: ["a", "b"],
      seen: ["a", "b"],
      touched: ["own"],
    });
    expect(result.fresh).toEqual([]);
    expect(ids(result.quiet)).toEqual(["own"]);
    const list = insertInPageOrder(
      [ticket("a"), ticket("b")],
      [ticket("a"), ticket("own"), ticket("b")],
      result.quiet,
    );
    expect(ids(list)).toEqual(["a", "own", "b"]);
  });

  it("an older ticket that only moves into the first page is not new", () => {
    const result = poll([ticket("a"), ticket("moved-up", before)], { listed: ["a"], seen: ["a"] });
    expect(result.fresh).toEqual([]);
    expect(result.quiet).toEqual([]);
  });

  it("a ticket that left the list and came back is not new", () => {
    const result = poll([ticket("back", after)], { listed: [], seen: ["back"] });
    expect(result.fresh).toEqual([]);
  });

  it("inserts at the end when nothing listed follows it on the page", () => {
    expect(
      ids(insertInPageOrder([ticket("a")], [ticket("a"), ticket("own")], [ticket("own")])),
    ).toEqual(["a", "own"]);
    expect(ids(insertInPageOrder([ticket("a")], [ticket("a")], [ticket("a")]))).toEqual(["a"]);
  });

  it("uses the server's Date header for the load time when there is one", () => {
    expect(servedAt("Mon, 14 Dec 2026 10:00:00 GMT", 1)).toBe(LOADED);
    expect(servedAt(null, 42)).toBe(42);
    expect(servedAt("not a date", 42)).toBe(42);
  });

  it("says one or many", () => {
    expect(newTicketsSentence(1)).toBe("1 new ticket in the queue.");
    expect(newTicketsSentence(3)).toBe("3 new tickets in the queue.");
  });
});
