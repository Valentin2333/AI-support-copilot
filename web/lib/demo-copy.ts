import { isTestSource, TEST_SOURCE_NOUN, type TestSource } from "./labels";
import type { DashboardConfig, ReplyStatus, TicketSource } from "./schemas";

export function utcClock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

export type DemoFacts = { demoMode: boolean; resetClock: string | null };

export function demoFacts(config: DashboardConfig | null): DemoFacts {
  if (!config?.demo_mode) return { demoMode: false, resetClock: null };
  return { demoMode: true, resetClock: utcClock(config.demo_reset_at) };
}

export type BannerCopy = { tone: "neutral" | "attention"; short: string; full: string };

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
  return {
    tone: "attention",
    short: "Demo not confirmed: replies may be emailed.",
    full: "Demo mode is not confirmed by the API, so approved replies to email tickets may be sent to customers.",
  };
}

export function notFoundResetSentence(facts: DemoFacts): string | null {
  if (!facts.demoMode || !facts.resetClock) return null;
  return `The public demo resets every day at ${facts.resetClock} UTC, so older ticket links stop working.`;
}

export type SendMode =
  | { kind: "email" }
  | { kind: "public_demo" }
  | { kind: "never_emailed"; source: TestSource };

export function sendMode(source: TicketSource, demoMode: boolean): SendMode {
  if (isTestSource(source)) return { kind: "never_emailed", source };
  return demoMode ? { kind: "public_demo" } : { kind: "email" };
}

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

export function emptyEditError(mode: SendMode): string {
  return mode.kind === "email"
    ? "Write a reply before sending, or cancel the edit."
    : "Write a reply before saving, or cancel the edit.";
}

export function replyWasEmailed(mode: SendMode, replyStatus: ReplyStatus): boolean {
  return mode.kind === "email" && replyStatus !== "none";
}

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

export function moneyEmailLine(mode: SendMode): string | null {
  if (mode.kind === "email") return null;
  return quickApproveCopy(mode).line;
}

export function moneyConfirmLabel(mode: SendMode, edited: boolean): string {
  if (mode.kind === "email") return edited ? "Send edited reply" : "Approve and send";
  return edited ? "Save edited reply" : "Approve";
}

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

export function demoPasswordToShow(
  webDemo: boolean,
  config: Pick<DashboardConfig, "demo_mode"> | null,
  password: string | null,
): string | null {
  if (!webDemo || config?.demo_mode !== true) return null;
  return password || null;
}
