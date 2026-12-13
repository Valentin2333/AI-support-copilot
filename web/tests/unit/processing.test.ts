import { describe, expect, it } from "vitest";
import {
  isTakingLong,
  pollDelayMs,
  processingStartMs,
  TAKING_LONG_AFTER_MS,
} from "@/lib/processing";

describe("isTakingLong", () => {
  const created = Date.parse("2026-12-12T10:00:00Z");

  it("is false before two minutes", () => {
    expect(isTakingLong(created, created + TAKING_LONG_AFTER_MS - 1)).toBe(false);
  });

  it("is true from two minutes after created_at", () => {
    expect(isTakingLong(created, created + TAKING_LONG_AFTER_MS)).toBe(true);
    expect(isTakingLong(created, created + 36 * 60_000)).toBe(true);
  });

  it("is false for an unparseable timestamp", () => {
    expect(isTakingLong(Number.NaN, Date.now())).toBe(false);
  });
});

describe("processingStartMs", () => {
  const created = "2026-12-13T10:00:00Z";

  it("is created_at for a ticket never reprocessed", () => {
    expect(processingStartMs(created, null)).toBe(Date.parse(created));
    expect(processingStartMs(created)).toBe(Date.parse(created));
  });

  it("is the later reprocessed_at, so an old ticket reprocessed now is not taking long", () => {
    const reprocessed = "2026-12-13T10:11:00Z";
    const start = processingStartMs(created, reprocessed);
    expect(start).toBe(Date.parse(reprocessed));
    const now = Date.parse(reprocessed) + 5_000;
    expect(isTakingLong(Date.parse(created), now)).toBe(true);
    expect(isTakingLong(start, now)).toBe(false);
    expect(isTakingLong(start, Date.parse(reprocessed) + TAKING_LONG_AFTER_MS)).toBe(true);
  });

  it("ignores an unparseable timestamp", () => {
    expect(processingStartMs(created, "not a date")).toBe(Date.parse(created));
    expect(processingStartMs("not a date", created)).toBe(Date.parse(created));
  });
});

describe("pollDelayMs", () => {
  const start = Date.parse("2026-12-13T10:00:00Z");

  it("polls every 2 s for the first minute after the page opened, then every 10 s", () => {
    expect(pollDelayMs(start, start, start + 1_000)).toBe(2_000);
    expect(pollDelayMs(start, start, start + 61_000)).toBe(10_000);
  });

  it("polls every 30 s once processing is taking longer, timed from the processing start", () => {
    expect(pollDelayMs(start, start, start + TAKING_LONG_AFTER_MS)).toBe(30_000);
    const reprocessed = start + 11 * 60_000;
    expect(pollDelayMs(reprocessed, reprocessed, reprocessed + 2_000)).toBe(2_000);
  });
});
