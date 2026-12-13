import { describe, expect, it } from "vitest";
import { freshTickets, newTicketsSentence } from "@/lib/queue-news";

const ticket = (id: string) => ({ id });

describe("new tickets in the queue", () => {
  it("counts only ids the queue has never had", () => {
    const page = [ticket("c"), ticket("b"), ticket("a")];
    expect(freshTickets(page, ["a", "b"]).map((item) => item.id)).toEqual(["c"]);
  });

  it("a reprocessed ticket that left the view and came back is not new", () => {
    const seen = new Set(["a", "b"]);
    const shownNow = ["b"];
    const page = [ticket("b"), ticket("a")];
    expect(freshTickets(page, seen, shownNow)).toEqual([]);
  });

  it("a ticket the page itself touched is not new", () => {
    const seen = new Set<string>();
    seen.add("opened");
    expect(freshTickets([ticket("opened"), ticket("other")], seen, [])).toEqual([ticket("other")]);
  });

  it("says one or many", () => {
    expect(newTicketsSentence(1)).toBe("1 new ticket in the queue.");
    expect(newTicketsSentence(3)).toBe("3 new tickets in the queue.");
  });
});
