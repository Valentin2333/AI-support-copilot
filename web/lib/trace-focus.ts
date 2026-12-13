export const TRACE_FOCUS_TTL_MS = 10_000;

type FocusRequest = { ticketId: string; requestedAt: number };

let pending: FocusRequest | null = null;

export function requestTraceFocus(ticketId: string, now: number = performance.now()) {
  pending = { ticketId, requestedAt: now };
}

export function takeTraceFocus(ticketId: string, now: number = performance.now()): boolean {
  if (!pending) return false;
  if (now - pending.requestedAt > TRACE_FOCUS_TTL_MS) {
    pending = null;
    return false;
  }
  if (pending.ticketId !== ticketId) return false;
  pending = null;
  return true;
}
