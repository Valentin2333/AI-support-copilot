import { spendLine } from "@/lib/budget-copy";
import type { LLMBudget } from "@/lib/schemas";

export function TodaySpend({ budget }: { budget: LLMBudget | null }) {
  const line = spendLine(budget);
  if (!line) return null;
  return (
    <p className="text-small text-fg-secondary" data-testid="today-spend">
      {line.reached ? (
        <span className="font-medium text-attention-fg">Budget reached. </span>
      ) : null}
      {line.text}
    </p>
  );
}
