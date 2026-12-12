import { cn } from "@/components/ui/cn";
import { StateIcon } from "@/components/ui/state-icon";
import { TONE_CLASSES } from "@/components/ui/tone";
import { formatMoney } from "@/lib/format";
import {
  APPROVAL_REASON,
  FINANCIAL_STATUS_LABEL,
  groupReasons,
  highestRisk,
  REASON_GROUPS,
  reasonExplanation,
} from "@/lib/labels";
import type { ApprovalReason, Category, OrderSnapshot } from "@/lib/schemas";

const LEAD: Record<ReturnType<typeof highestRisk>, string> = {
  security:
    "Security check: read the customer's email carefully. It may try to manipulate the AI or ask for sensitive data.",
  money: "Money is involved. This reply cannot be sent without your decision.",
  attention: "The AI could not send this reply on its own. Check it before it goes out.",
};

const RULE: Record<ReturnType<typeof highestRisk>, string> = {
  security: "border-l-danger-rule",
  money: "border-l-money-rule",
  attention: "border-l-attention-rule",
};

// The header band takes the same risk tone as the rule (DESIGN 14.6, D-64).
const BAND_TONE = { security: "danger", money: "money", attention: "attention" } as const;

/**
 * The approval slip (DESIGN 14.6), the product's signature: a heavy risk-colored rule, a header
 * band tinted in the same risk tone with the heading and a plain-language lead, and every
 * reason a person is needed, grouped Security, Money, Draft checks, Context, on the surface
 * below. Reads in order for screen readers: heading, lead, groups as lists.
 */
export function ApprovalSlip({
  ticket,
  order,
  thresholdPercent,
  headingLevel = 2,
  title = "Needs your approval",
}: {
  ticket: { category: Category | null; approval_reasons: ApprovalReason[] };
  order: OrderSnapshot | null;
  thresholdPercent: number;
  headingLevel?: 2 | 3;
  title?: string | null;
}) {
  const risk = highestRisk(ticket);
  const groups = groupReasons(ticket.approval_reasons);
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const showMoneyFacts = order && groups.some((group) => group.group === "money");
  const band = TONE_CLASSES[BAND_TONE[risk]];
  const hasBody = showMoneyFacts || groups.length > 0;

  return (
    <div
      data-testid="approval-slip"
      data-risk={risk}
      className={cn(
        "overflow-hidden rounded-lg border border-line border-l-4 bg-surface shadow-xs",
        RULE[risk],
      )}
    >
      <div
        data-testid="approval-slip-band"
        className={cn("px-4 py-3 xl:px-6 xl:py-4", band.bg, hasBody && cn("border-b", band.line))}
      >
        {title ? <Heading className="text-heading text-fg">{title}</Heading> : null}
        <p className={cn("text-body text-fg", title && "mt-1")}>{LEAD[risk]}</p>
      </div>
      {hasBody ? (
        <div className="space-y-4 p-4 xl:p-6">
          {showMoneyFacts ? <MoneyFacts order={order} /> : null}
          {groups.length > 0 ? (
            <ReasonGroups groups={groups} thresholdPercent={thresholdPercent} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ReasonGroups({
  groups,
  thresholdPercent,
}: {
  groups: ReturnType<typeof groupReasons>;
  thresholdPercent: number;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {groups.map(({ group, reasons }) => {
        const meta = REASON_GROUPS[group];
        const tone = TONE_CLASSES[meta.tone];
        return (
          <div key={group} className="min-w-0">
            <p className={cn("flex items-center gap-1.5 font-semibold text-small", tone.fg)}>
              <StateIcon name={meta.icon} size={16} className={tone.icon} />
              {meta.label}
            </p>
            <ul className="mt-1.5 space-y-2" aria-label={meta.label}>
              {reasons.map((reason) => (
                <li key={reason}>
                  <p className="font-medium text-body text-fg">{APPROVAL_REASON[reason].label}</p>
                  <p className="text-small text-fg-secondary">
                    {reasonExplanation(reason, thresholdPercent)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** "Order #1042 · Paid · Total €84.00 · Refunded so far €0.00" with tabular figures. */
export function MoneyFacts({ order, className }: { order: OrderSnapshot; className?: string }) {
  const refunded = order.refunds.reduce(
    (sum, refund) => sum + Number.parseFloat(refund.amount || "0"),
    0,
  );
  const facts = [
    `Order ${order.name}`,
    FINANCIAL_STATUS_LABEL[order.financial_status] ?? order.financial_status,
    `Total ${formatMoney(order.total_price, order.currency)}`,
    `Refunded so far ${formatMoney(refunded, order.currency)}`,
  ];
  return (
    <p
      data-testid="money-facts"
      className={cn("tabular rounded-md bg-money-bg px-3 py-2 text-body text-money-fg", className)}
    >
      {facts.join(" · ")}
    </p>
  );
}
