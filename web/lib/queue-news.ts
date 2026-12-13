export function freshTickets<T extends { id: string }>(
  page: T[],
  ...known: Iterable<string>[]
): T[] {
  const seen = new Set<string>();
  for (const ids of known) for (const id of ids) seen.add(id);
  return page.filter((item) => !seen.has(item.id));
}

export function newTicketsSentence(count: number): string {
  return `${count} new ${count === 1 ? "ticket" : "tickets"} in the queue.`;
}
