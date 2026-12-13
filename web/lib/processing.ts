export const TAKING_LONG_AFTER_MS = 2 * 60_000;

export function isTakingLong(createdMs: number, nowMs: number): boolean {
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs >= TAKING_LONG_AFTER_MS;
}
