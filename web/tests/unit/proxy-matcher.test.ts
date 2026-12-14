import { AsyncLocalStorage } from "node:async_hooks";
import { describe, expect, it } from "vitest";

Object.assign(globalThis, { AsyncLocalStorage });

const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server.js");
const { config } = await import("@/proxy");

const runsProxy = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("proxy matcher", () => {
  it("lets only the upload route check its own session", () => {
    expect(runsProxy("/api/test-email")).toBe(false);
    expect(runsProxy("/api/test-email?x=1")).toBe(false);
  });

  it.each([
    "/api/test-email/",
    "/api/test-emails",
    "/api/test-email/extra",
    "/api/test-email.json",
    "/api/tickets",
    "/api/summary",
    "/test-email",
    "/inbox",
    "/tickets/0b0c3a5e-2f39-4c56-9f61-7d1b8a3b1f00",
  ])("runs the session check for %s", (url) => {
    expect(runsProxy(url)).toBe(true);
  });

  it("skips static files", () => {
    expect(runsProxy("/_next/static/chunk.js")).toBe(false);
    expect(runsProxy("/favicon.ico")).toBe(false);
  });
});
