import type { TicketStatus, TicketTrace } from "./schemas";
import { isWorking } from "./trace";

export type TraceRead<E> = {
  result: { ok: true; data: TicketTrace } | { ok: false; error: E };
  renderedAt: number;
};

export function readIsOlderThanTicket<E>(read: TraceRead<E>, ticketStatus: TicketStatus): boolean {
  if (!read.result.ok || isWorking(ticketStatus)) return false;
  return read.result.data.runs.some((run) => run.status === "running");
}

export async function settleTrace<E>(
  first: Promise<TraceRead<E>>,
  ticketStatus: TicketStatus,
  readAgain: () => Promise<TraceRead<E>>,
): Promise<TraceRead<E>> {
  const read = await first;
  return readIsOlderThanTicket(read, ticketStatus) ? readAgain() : read;
}
