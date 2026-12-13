import { utcClock } from "./demo-copy";
import { formatUsd, plural } from "./format";
import type { LLMBudget } from "./schemas";

export const BUDGET_ERROR_TEXT = "daily LLM budget reached";

export function isBudgetFailure(ticket: {
  status: string;
  error: string | null;
  failure_reason?: string | null;
}): boolean {
  if (ticket.status !== "failed") return false;
  if (ticket.failure_reason !== undefined) return ticket.failure_reason === "llm_budget";
  return ticket.error?.includes(BUDGET_ERROR_TEXT) ?? false;
}

export function budgetResetClock(budget: Pick<LLMBudget, "resets_at"> | null): string {
  return utcClock(budget?.resets_at) ?? "00:00";
}

export function budgetReachedUntil(budget: LLMBudget | null, now?: number): string | null {
  if (!budget?.applies || budget.reached !== true) return null;
  if (now !== undefined && Date.parse(budget.resets_at) <= now) return null;
  return budgetResetClock(budget);
}

export function budgetFailureBody(budget: LLMBudget | null): string {
  return `The agent stopped before drafting because today’s LLM budget is used up. The budget resets at ${budgetResetClock(budget)} UTC; reprocess the ticket after that.`;
}

export function queueBudgetCopy(clock: string): { visible: string; hidden: string } {
  return {
    visible: `Daily AI budget used up until ${clock}\u00a0UTC.`,
    hidden: " New tickets fail until then; failed tickets can be reprocessed after that.",
  };
}

export function testEmailBudgetBody(clock: string): string {
  return `A test ticket created now fails without a draft. The budget resets at ${clock} UTC; you can reprocess it then.`;
}

export function spendLine(budget: LLMBudget | null): { reached: boolean; text: string } | null {
  if (!budget?.applies || budget.spent_today_usd === null) return null;
  const unpriced = budget.unpriced_calls_today ?? 0;
  const text = [
    `Today’s LLM spend: ${formatUsd(budget.spent_today_usd)} of the ${formatUsd(budget.daily_budget_usd)} daily budget.`,
    `Resets at ${budgetResetClock(budget)} UTC.`,
    unpriced > 0
      ? `Includes ${plural(unpriced, "call")} without a known price, counted at $0.01 each.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  return { reached: budget.reached === true, text };
}
