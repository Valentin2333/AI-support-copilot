type Polled = { id: string; received_at: string };

export type PollState = {
  listed: Iterable<string>;
  seen: ReadonlySet<string>;
  touched: ReadonlySet<string>;
  loadedAt: number;
};

export function sortPolled<T extends Polled>(
  page: T[],
  state: PollState,
): { fresh: T[]; quiet: T[] } {
  const listed = new Set(state.listed);
  const fresh: T[] = [];
  const quiet: T[] = [];
  for (const item of page) {
    if (listed.has(item.id)) continue;
    if (state.touched.has(item.id)) quiet.push(item);
    else if (!state.seen.has(item.id) && Date.parse(item.received_at) > state.loadedAt)
      fresh.push(item);
  }
  return { fresh, quiet };
}

export function insertInPageOrder<T extends { id: string }>(
  current: T[],
  page: T[],
  extra: T[],
): T[] {
  if (extra.length === 0) return current;
  const rank = new Map(page.map((item, index) => [item.id, index]));
  const result = [...current];
  for (const item of extra) {
    if (result.some((other) => other.id === item.id)) continue;
    const at = rank.get(item.id) ?? Number.POSITIVE_INFINITY;
    const after = result.findIndex((other) => (rank.get(other.id) ?? -1) > at);
    if (after !== -1) {
      result.splice(after, 0, item);
      continue;
    }
    result.push(item);
  }
  return result;
}

export function servedAt(dateHeader: string | null, fallback: number): number {
  const parsed = dateHeader ? Date.parse(dateHeader) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function newTicketsSentence(count: number): string {
  return `${count} new ${count === 1 ? "ticket" : "tickets"} in the queue.`;
}
