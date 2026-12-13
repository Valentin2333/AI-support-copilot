import { isTestSource, TEST_SOURCE_NOUN, type TestSource } from "./labels";
import type { DashboardConfig, ReplyStatus, TicketSource } from "./schemas";

/**
 * Demo copy (DESIGN 12.1, 14.7, 16.2, 20.3, 20.4; D-49 to D-51). The dashboard states that
 * replies are never emailed, or that the demo resets, only when the API says it enforces it
 * (`GET /dashboard/config`): the web server's DEMO_MODE alone shows the banner and nothing more.
 * Pure functions, so every variant is unit tested.
 */

/** "03:00": the UTC time of day of an ISO timestamp, 24-hour. Null when it cannot be read. */
export function utcClock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** What the API reports about demo mode; `null` config means it could not be read. */
export type DemoFacts = { demoMode: boolean; resetClock: string | null };

export function demoFacts(config: DashboardConfig | null): DemoFacts {
  if (!config?.demo_mode) return { demoMode: false, resetClock: null };
  return { demoMode: true, resetClock: utcClock(config.demo_reset_at) };
}

/** `attention`: the API does not confirm demo mode, so approvals may email customers (D-51). */
export type BannerCopy = { tone: "neutral" | "attention"; short: string; full: string };

/** The demo banner (12.1). Only shown when the web server runs with DEMO_MODE=true. */
export function bannerCopy(facts: DemoFacts): BannerCopy {
  const password = "Anyone with the password shown on the sign-in page can make changes.";
  if (facts.demoMode && facts.resetClock) {
    return {
      tone: "neutral",
      short: `Public demo: no emails, resets daily at ${facts.resetClock} UTC.`,
      full: `Public demo with sample data. Replies are never emailed, and all tickets reset every day at ${facts.resetClock} UTC. ${password}`,
    };
  }
  if (facts.demoMode) {
    return {
      tone: "neutral",
      short: "Public demo: replies are never emailed.",
      full: `Public demo with sample data. Replies are never emailed. ${password}`,
    };
  }
  // D-51: the API does not confirm demo mode (or cannot be read), so nothing about sample data,
  // a reset or the password is known; what matters is that approvals may email customers.
  return {
    tone: "attention",
    short: "Demo not confirmed: replies may be emailed.",
    full: "Demo mode is not confirmed by the API, so approved replies to email tickets may be sent to customers.",
  };
}

/** The ticket not-found page's second sentence (20.3), or null when there is none. */
export function notFoundResetSentence(facts: DemoFacts): string | null {
  if (!facts.demoMode || !facts.resetClock) return null;
  return `The public demo resets every day at ${facts.resetClock} UTC, so older ticket links stop working.`;
}

/**
 * Where an approved reply goes:
 * - `email`: the outbox emails it (an n8n ticket outside demo mode).
 * - `public_demo`: never emailed because the API runs the public demo (an n8n ticket in demo
 *   mode, D-49).
 * - `never_emailed`: never emailed because of the ticket's source (test form, demo seed or
 *   eval). The source is kept so the copy names the ticket the way its header notice does (D-77).
 * Only `email` ever says "send"; the other two say "approve" or "save" (D-78).
 */
export type SendMode =
  | { kind: "email" }
  | { kind: "public_demo" }
  | { kind: "never_emailed"; source: TestSource };

export function sendMode(source: TicketSource, demoMode: boolean): SendMode {
  if (isTestSource(source)) return { kind: "never_emailed", source };
  return demoMode ? { kind: "public_demo" } : { kind: "email" };
}

/** The decision bar's primary label and helper line (14.7). Never-emailed replies never say "send". */
export function decisionBarCopy(
  mode: SendMode,
  { editing, money }: { editing: boolean; money: boolean },
): { primary: string; helper: string | null } {
  if (editing) {
    if (mode.kind === "email")
      return { primary: money ? "Review and send…" : "Send edited reply", helper: null };
    return { primary: money ? "Review and save…" : "Save edited reply", helper: null };
  }
  if (money) return { primary: "Review and approve…", helper: null };
  if (mode.kind === "never_emailed")
    return {
      primary: "Approve",
      helper: `${TEST_SOURCE_NOUN[mode.source]}: the reply will not be emailed.`,
    };
  if (mode.kind === "public_demo")
    return { primary: "Approve", helper: "Demo: the reply will not be emailed." };
  return { primary: "Approve and send", helper: null };
}

/** The inline error for an empty edited reply (14.7, D-78): "saving" wherever nothing is emailed. */
export function emptyEditError(mode: SendMode): string {
  return mode.kind === "email"
    ? "Write a reply before sending, or cancel the edit."
    : "Write a reply before saving, or cancel the edit.";
}

export function replyWasEmailed(mode: SendMode, replyStatus: ReplyStatus): boolean {
  return mode.kind === "email" && replyStatus !== "none";
}

/** The quick-approve dialog (15.6, 14.7). */
export function quickApproveCopy(mode: SendMode): { title: string; confirm: string; line: string } {
  if (mode.kind === "never_emailed")
    return {
      title: "Approve this reply?",
      confirm: "Approve",
      line: `${TEST_SOURCE_NOUN[mode.source]}: nothing is emailed.`,
    };
  if (mode.kind === "public_demo")
    return { title: "Approve this reply?", confirm: "Approve", line: "Demo: nothing is emailed." };
  return {
    title: "Approve and send this reply?",
    confirm: "Approve and send",
    line: "The reply is queued and sent by the outbox.",
  };
}

/** The money dialog's last line about email (15.6, D-52), like the quick dialog; none for email. */
export function moneyEmailLine(mode: SendMode): string | null {
  if (mode.kind === "email") return null;
  return quickApproveCopy(mode).line;
}

/** The money dialog's confirm button (15.6, 14.7, D-78). */
export function moneyConfirmLabel(mode: SendMode, edited: boolean): string {
  if (mode.kind === "email") return edited ? "Send edited reply" : "Approve and send";
  return edited ? "Save edited reply" : "Approve";
}

/**
 * The toast after an approval (20.4). It follows the `reply_status` the API returned, never an
 * assumption: an email ticket the API did not queue says so.
 */
export function approvedToast({
  source,
  replyStatus,
  demoMode,
}: {
  source: TicketSource;
  replyStatus: ReplyStatus;
  demoMode: boolean;
}): string {
  if (isTestSource(source)) return `Approved. ${TEST_SOURCE_NOUN[source]}: nothing was emailed.`;
  if (replyStatus !== "none") return "Approved. The reply is queued for sending.";
  return demoMode
    ? "Approved. Not emailed: this public demo never sends replies."
    : "Approved. The reply was not queued for sending; see the Delivery section.";
}

/**
 * The demo password on the sign-in page: only when the dashboard runs with DEMO_MODE=true
 * **and** the API confirms demo mode (it is what stops emails and resets the data). A mismatch
 * or an unreadable config shows no password: anyone holding it could otherwise approve replies
 * that a non-demo API emails to real customers.
 */
export function demoPasswordToShow(
  webDemo: boolean,
  config: Pick<DashboardConfig, "demo_mode"> | null,
  password: string | null,
): string | null {
  if (!webDemo || config?.demo_mode !== true) return null;
  return password || null;
}
