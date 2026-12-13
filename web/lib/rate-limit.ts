export type RateLimitResult = { ok: true } | { ok: false; retryAfterS: number };

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  hit(key: string, nowMs: number = Date.now()): RateLimitResult {
    this.sweep(nowMs);
    const recent = this.recent(key, nowMs);
    if (recent.length >= this.limit) {
      const oldest = recent[0] ?? nowMs;
      return {
        ok: false,
        retryAfterS: Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000)),
      };
    }
    recent.push(nowMs);
    this.hits.set(key, recent);
    return { ok: true };
  }

  check(key: string, nowMs: number = Date.now()): RateLimitResult {
    const recent = this.recent(key, nowMs);
    if (recent.length < this.limit) return { ok: true };
    const oldest = recent[0] ?? nowMs;
    return {
      ok: false,
      retryAfterS: Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000)),
    };
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  get size(): number {
    return this.hits.size;
  }

  private recent(key: string, nowMs: number): number[] {
    const since = nowMs - this.windowMs;
    return (this.hits.get(key) ?? []).filter((time) => time > since);
  }

  private sweep(nowMs: number): void {
    if (nowMs - this.lastSweep < this.windowMs && this.hits.size < this.maxKeys) return;
    this.lastSweep = nowMs;
    const since = nowMs - this.windowMs;
    for (const [key, times] of this.hits) {
      if (!times.some((time) => time > since)) this.hits.delete(key);
    }
    for (const key of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(key);
    }
  }
}

export function hitAll(checks: ReadonlyArray<[RateLimiter, string]>, nowMs = Date.now()) {
  for (const [limiter, key] of checks) {
    const verdict = limiter.check(key, nowMs);
    if (!verdict.ok) return verdict;
  }
  for (const [limiter, key] of checks) limiter.hit(key, nowMs);
  return { ok: true } as const;
}
