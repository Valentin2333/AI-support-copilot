export const TICKETS_CHANGED_EVENT = "support-copilot:tickets-changed";

export function notifyTicketsChanged() {
  window.dispatchEvent(new Event(TICKETS_CHANGED_EVENT));
}
