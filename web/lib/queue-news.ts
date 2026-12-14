export type PollState = {
  listed: Iterable<string>;
  touched: ReadonlySet<string>;
};

export type PollResult<T> = { fresh: T[]; quiet: T[]; reset: boolean };

export function sortPolled<T extends { id: string }>(page: T[], state: PollState): PollResult<T> {
  const listed = new Set(state.listed);
  const unlisted = page.filter((item) => !listed.has(item.id));
  const reset = page.length > 0 && unlisted.length === page.length && listed.size > 0;
  if (reset) return { fresh: unlisted, quiet: [], reset };
  return {
    fresh: unlisted.filter((item) => !state.touched.has(item.id)),
    quiet: unlisted.filter((item) => state.touched.has(item.id)),
    reset,
  };
}

export function insertInPageOrder<T extends { id: string }>(
  current: T[],
  page: T[],
  extra: T[],
): T[] {
  const rank = new Map(page.map((item, index) => [item.id, index]));
  const result = [...current];
  for (const item of extra) {
    const at = rank.get(item.id);
    if (at === undefined || result.some((other) => other.id === item.id)) continue;
    let position = 0;
    result.forEach((other, index) => {
      const otherRank = rank.get(other.id);
      if (otherRank !== undefined && otherRank < at) position = index + 1;
    });
    result.splice(position, 0, item);
  }
  return result;
}

export function newTicketsSentence(count: number): string {
  return `${count} new ${count === 1 ? "ticket" : "tickets"} in the queue.`;
}
