import { describe, expect, it } from "vitest";
import { requestTraceFocus, TRACE_FOCUS_TTL_MS, takeTraceFocus } from "@/lib/trace-focus";

const TICKET = "6f0c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f";
const OTHER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

describe("trace focus request", () => {
  it("is taken once by the ticket it was made for", () => {
    requestTraceFocus(TICKET, 1_000);
    expect(takeTraceFocus(TICKET, 1_200)).toBe(true);
    expect(takeTraceFocus(TICKET, 1_300)).toBe(false);
  });

  it("is not taken by another ticket, and stays for its own", () => {
    requestTraceFocus(TICKET, 1_000);
    expect(takeTraceFocus(OTHER, 1_100)).toBe(false);
    expect(takeTraceFocus(TICKET, 1_200)).toBe(true);
  });

  it("still counts at the end of its window", () => {
    requestTraceFocus(TICKET, 1_000);
    expect(takeTraceFocus(TICKET, 1_000 + TRACE_FOCUS_TTL_MS)).toBe(true);
  });

  it("is ignored and dropped once it is older than the window", () => {
    requestTraceFocus(TICKET, 1_000);
    expect(takeTraceFocus(TICKET, 1_001 + TRACE_FOCUS_TTL_MS)).toBe(false);
    expect(takeTraceFocus(TICKET, 1_002)).toBe(false);
  });

  it("is ignored when the ticket is opened again much later", () => {
    requestTraceFocus(TICKET, 5_000);
    expect(takeTraceFocus(TICKET, 5_000 + 60_000)).toBe(false);
  });

  it("starts a new window when it is asked for again", () => {
    requestTraceFocus(TICKET, 1_000);
    requestTraceFocus(TICKET, 9_000);
    expect(takeTraceFocus(TICKET, 1_000 + TRACE_FOCUS_TTL_MS + 500)).toBe(true);
  });

  it("is replaced by a request for another ticket", () => {
    requestTraceFocus(TICKET, 1_000);
    requestTraceFocus(OTHER, 1_100);
    expect(takeTraceFocus(TICKET, 1_200)).toBe(false);
    expect(takeTraceFocus(OTHER, 1_300)).toBe(true);
  });

  it("defaults to the page's monotonic clock", () => {
    requestTraceFocus(TICKET);
    expect(takeTraceFocus(TICKET)).toBe(true);
  });
});
