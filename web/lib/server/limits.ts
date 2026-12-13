import "server-only";
import { headers } from "next/headers";
import { clientAddress } from "@/lib/client-address";
import { hitAll, RateLimiter, type RateLimitResult } from "@/lib/rate-limit";
import { trustedProxyHops } from "./env";

const MINUTE = 60_000;

const store = globalThis as typeof globalThis & {
  __copilotLimits?: ReturnType<typeof createLimiters>;
};

function createLimiters() {
  return {
    signInPerIp: new RateLimiter(5, MINUTE),
    signInGlobal: new RateLimiter(30, MINUTE),
    decisionPerSession: new RateLimiter(30, MINUTE),
    decisionPerIp: new RateLimiter(60, MINUTE),
    testEmailPerSession: new RateLimiter(5, MINUTE),
    testEmailPerIp: new RateLimiter(10, MINUTE),
    readsPerSession: new RateLimiter(240, MINUTE),
  };
}

function limiters() {
  store.__copilotLimits ??= createLimiters();
  return store.__copilotLimits;
}

const SHARED_CLIENT = "shared";

export async function clientIp(): Promise<string | null> {
  const headerList = await headers();
  return clientAddress(headerList.get("x-forwarded-for"), trustedProxyHops());
}

async function clientKey(): Promise<string> {
  return (await clientIp()) ?? SHARED_CLIENT;
}

export type SignInGate = {
  check: () => RateLimitResult;
  recordFailure: () => void;
};

export async function signInGate(): Promise<SignInGate> {
  const l = limiters();
  const ip = await clientIp();
  const checks: Array<[RateLimiter, string]> = [[l.signInGlobal, "all"]];
  if (ip) checks.push([l.signInPerIp, ip]);
  return {
    check: () => {
      for (const [limiter, key] of checks) {
        const verdict = limiter.check(key);
        if (!verdict.ok) return verdict;
      }
      return { ok: true };
    },
    recordFailure: () => {
      for (const [limiter, key] of checks) limiter.hit(key);
    },
  };
}

export async function limitDecision(sessionId: string): Promise<RateLimitResult> {
  const l = limiters();
  return hitAll([
    [l.decisionPerIp, await clientKey()],
    [l.decisionPerSession, sessionId],
  ]);
}

export async function limitTestEmail(sessionId: string): Promise<RateLimitResult> {
  const l = limiters();
  return hitAll([
    [l.testEmailPerIp, await clientKey()],
    [l.testEmailPerSession, sessionId],
  ]);
}

export function limitReads(sessionId: string): RateLimitResult {
  return limiters().readsPerSession.hit(sessionId);
}
