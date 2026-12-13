const PREFIX = "support-copilot:reply-draft:";

export const replyDraftKey = (ticketId: string) => `${PREFIX}${ticketId}`;

export function clearReplyDrafts(storage: Pick<Storage, "length" | "key" | "removeItem">): void {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}

export function clearReplyDraftsInThisTab(): void {
  if (typeof window === "undefined") return;
  try {
    clearReplyDrafts(window.sessionStorage);
  } catch {}
}
