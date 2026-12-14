import { describe, expect, it } from "vitest";
import { insertInPageOrder, newTicketsSentence, sortPolled } from "@/lib/queue-news";

const ticket = (id: string) => ({ id });
const ids = (items: { id: string }[]) => items.map((item) => item.id);
const page = (...names: string[]) => names.map(ticket);

function poll(items: { id: string }[], listed: string[], touched: string[] = []) {
  return sortPolled(items, { listed, touched: new Set(touched) });
}

describe("what a queue poll offers", () => {
  it("a ticket decided elsewhere that enters the Approved view is offered through the banner", () => {
    const result = poll(page("decided-elsewhere", "a", "b"), ["a", "b"]);
    expect(ids(result.fresh)).toEqual(["decided-elsewhere"]);
    expect(result.quiet).toEqual([]);
    expect(result.reset).toBe(false);
  });

  it("a webhook ticket still processing at load that enters Needs approval is offered", () => {
    const result = poll(page("a", "was-processing"), ["a"]);
    expect(ids(result.fresh)).toEqual(["was-processing"]);
  });

  it("a ticket this page touched is inserted quietly instead", () => {
    const result = poll(page("a", "own", "b"), ["a", "b"], ["own"]);
    expect(result.fresh).toEqual([]);
    expect(ids(result.quiet)).toEqual(["own"]);
    expect(ids(insertInPageOrder(page("a", "b"), page("a", "own", "b"), result.quiet))).toEqual([
      "a",
      "own",
      "b",
    ]);
  });

  it("your own ticket enters an empty, filtered list quietly", () => {
    const result = poll(page("own"), [], ["own"]);
    expect(ids(result.quiet)).toEqual(["own"]);
    expect(result.reset).toBe(false);
  });

  it("after a demo reset the banner offers the whole new page and touched ids are dropped", () => {
    const result = poll(page("n1", "n2", "own"), ["old1", "old2"], ["own"]);
    expect(result.reset).toBe(true);
    expect(ids(result.fresh)).toEqual(["n1", "n2", "own"]);
    expect(result.quiet).toEqual([]);
  });

  it("a listed ticket is never announced", () => {
    const result = poll(page("a", "b"), ["a", "b"], ["a"]);
    expect(result).toEqual({ fresh: [], quiet: [], reset: false });
  });

  it("an empty page is not a reset", () => {
    expect(poll([], ["a"]).reset).toBe(false);
  });
});

describe("quiet insertion keeps the server's order", () => {
  it("after Load more, a ticket that sorts after every listed page-one item goes before page two", () => {
    const listed = page("p1a", "p1b", "p2a", "p2b");
    const polled = page("p1a", "p1b", "own");
    expect(ids(insertInPageOrder(listed, polled, [ticket("own")]))).toEqual([
      "p1a",
      "p1b",
      "own",
      "p2a",
      "p2b",
    ]);
  });

  it("goes first when it sorts before every listed item", () => {
    expect(ids(insertInPageOrder(page("a", "b"), page("own", "a", "b"), [ticket("own")]))).toEqual([
      "own",
      "a",
      "b",
    ]);
  });

  it("never duplicates a listed ticket or inserts one that is not on the page", () => {
    expect(ids(insertInPageOrder(page("a"), page("a"), [ticket("a")]))).toEqual(["a"]);
    expect(ids(insertInPageOrder(page("a"), page("a"), [ticket("elsewhere")]))).toEqual(["a"]);
  });
});

describe("announcement", () => {
  it("says one or many", () => {
    expect(newTicketsSentence(1)).toBe("1 new ticket in the queue.");
    expect(newTicketsSentence(3)).toBe("3 new tickets in the queue.");
  });
});
