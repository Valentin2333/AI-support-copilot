import { budgetResetClock } from "./budget-copy";
import { FIELD_INPUT, isUsedField, lowerLabel } from "./documents";
import type { LLMBudget } from "./schemas";

export type ConfirmFailure = {
  kind: string;
  code: string | null;
  field: string | null;
  retryAfterS: number | null;
};

export type ConfirmErrorView =
  | { type: "field"; field: string; text: string }
  | {
      type: "notice";
      tone: "attention" | "danger";
      text: string;
      action: "reload" | "inbox" | null;
      changedField?: string | null;
    };

export const FIELD_CHANGED = "field_changed";

const CHANGED_WHILE_CHECKING =
  "This ticket was decided or changed while you were checking it. Nothing was saved. Reload to see its current state.";

export function fieldChangedText(field: string | null): string {
  const what = field && isUsedField(field) ? `the ${lowerLabel(field)}` : "a value";
  return `Someone else changed ${what} on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again.`;
}

export function tooManyChangesText(retryAfterS: number | null): string {
  const seconds =
    retryAfterS !== null && Number.isFinite(retryAfterS) && retryAfterS > 0
      ? Math.ceil(retryAfterS)
      : 60;
  return `Too many changes in a short time. Nothing was saved. Wait ${seconds} seconds, then try again.`;
}

export function reloadedText(label: string): string {
  return `Reloaded. Check the new value of the ${label}.`;
}

export function splitByChangeText(label: string): string {
  return `Nothing was saved: someone else changed the ${label}. Check the new value.`;
}

export const CONFIRM_FAILED = "Your check could not be saved. Nothing changed. Try again.";

export function budgetRefusal(budget: Pick<LLMBudget, "resets_at"> | null): string {
  return `Nothing was saved: this change needs the agent to run again, and the daily AI budget is used up. Try again after ${budgetResetClock(budget)} UTC.`;
}

export function testFormLimitText(retryAfterS: number | null): string {
  const head =
    "Nothing was saved: this change needs the agent to run again, and the test form has reached its limit for now.";
  if (retryAfterS === null || !Number.isFinite(retryAfterS) || retryAfterS < 0)
    return `${head} Try again later.`;
  const minutes = Math.max(1, Math.ceil(retryAfterS / 60));
  return `${head} Try again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

export const TEST_FORM_OFF =
  "Nothing was saved: this change needs the agent to run again, and the test form is turned off on this server. Checks that don't send the ticket back to the agent can still be saved, and you can still reject the ticket.";

const danger = (text: string, action: "reload" | "inbox" | null = null): ConfirmErrorView => ({
  type: "notice",
  tone: "danger",
  text,
  action,
});

const attention = (text: string, action: "reload" | null = null): ConfirmErrorView => ({
  type: "notice",
  tone: "attention",
  text,
  action,
});

export function confirmErrorView(
  failure: ConfirmFailure,
  context: { demoMode: boolean; budget: Pick<LLMBudget, "resets_at"> | null },
): ConfirmErrorView {
  switch (failure.code) {
    case "invalid_value":
      return failure.field && isUsedField(failure.field)
        ? { type: "field", field: failure.field, text: FIELD_INPUT[failure.field].invalid }
        : danger(CONFIRM_FAILED);
    case "ticket_processing":
      return attention(
        "The agent is processing this ticket again, so nothing was saved. Check the fields when it has finished.",
        "reload",
      );
    case "ticket_not_awaiting_approval":
      return danger(CHANGED_WHILE_CHECKING, "reload");
    case FIELD_CHANGED:
      return {
        type: "notice",
        tone: "attention",
        text: fieldChangedText(failure.field),
        action: "reload",
        changedField: failure.field,
      };
    case "llm_budget_reached":
      return attention(budgetRefusal(context.budget));
    case "document_not_found":
      return danger("This attachment is no longer on the ticket. Nothing was saved.", "reload");
    case "field_not_found":
      return danger("This value is no longer on the attachment. Nothing was saved.", "reload");
    case "ticket_not_found":
      return danger(
        context.demoMode
          ? "This ticket no longer exists (the public demo resets daily). Nothing was saved."
          : "This ticket no longer exists. Nothing was saved.",
        "inbox",
      );
    case "test_form_limit_reached":
      return attention(testFormLimitText(failure.retryAfterS));
    case "test_form_turned_off":
      return attention(TEST_FORM_OFF);
    default:
      break;
  }
  if (failure.kind === "rate_limited") return attention(tooManyChangesText(failure.retryAfterS));
  if (failure.kind === "not_configured")
    return danger(
      "The dashboard is not allowed to call the API. Check DASHBOARD_API_TOKEN on both services. Nothing was saved.",
    );
  return danger(CONFIRM_FAILED);
}
