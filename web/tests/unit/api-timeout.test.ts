import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

const { apiRequest } = await import("@/lib/server/api");

const schema = z.object({ ok: z.boolean() });

function bodyThatFails(error: unknown): Response {
  const response = new Response("{}", { status: 200 });
  vi.spyOn(response, "json").mockRejectedValue(error);
  return response;
}

describe("apiRequest failure kinds", () => {
  beforeEach(() => {
    vi.stubEnv("DASHBOARD_API_TOKEN", "t".repeat(32));
    vi.stubEnv("DASHBOARD_API_URL", "http://api.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports its own timeout as timeout", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("", "TimeoutError")));
    const result = await apiRequest("/tickets/x/trace", schema, { timeoutMs: 5 });
    expect(result).toMatchObject({ ok: false, error: { kind: "timeout", status: null } });
  });

  it("reports a refused connection as unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const result = await apiRequest("/tickets/x/trace", schema);
    expect(result).toMatchObject({ ok: false, error: { kind: "unreachable" } });
  });

  it("reports a timeout while reading the body as timeout, not an invalid response", async () => {
    const response = bodyThatFails(new DOMException("", "TimeoutError"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const result = await apiRequest("/tickets/x/trace", schema);
    expect(result).toMatchObject({ ok: false, error: { kind: "timeout", status: 200 } });
  });

  it("still reports a body that is not JSON as an invalid response", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not json", { status: 200 })));
    const result = await apiRequest("/tickets/x/trace", schema);
    expect(result).toMatchObject({ ok: false, error: { kind: "invalid_response" } });
  });

  it("passes a timeout signal to fetch", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    const result = await apiRequest("/tickets/x/trace", schema, { timeoutMs: 5_000 });
    expect(result).toEqual({ ok: true, data: { ok: true }, status: 200 });
    expect(fetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
