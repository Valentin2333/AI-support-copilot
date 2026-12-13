export const TAKING_LONG_AFTER_MS = 2 * 60_000;
export const FAST_POLL_FOR_MS = 60_000;

export function isTakingLong(createdMs: number, nowMs: number): boolean {
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs >= TAKING_LONG_AFTER_MS;
}

export function processingStartMs(createdAt: string, reprocessedAt?: string | null): number {
  const created = Date.parse(createdAt);
  const reprocessed = reprocessedAt ? Date.parse(reprocessedAt) : Number.NaN;
  if (Number.isNaN(reprocessed)) return created;
  if (Number.isNaN(created)) return reprocessed;
  return Math.max(created, reprocessed);
}

export function pollDelayMs(startMs: number, openedMs: number, nowMs: number): number {
  if (isTakingLong(startMs, nowMs)) return 30_000;
  return nowMs - openedMs < FAST_POLL_FOR_MS ? 2_000 : 10_000;
}
