import type { ReactNode } from "react";
import { cn } from "./cn";

export type Kpi = { label: string; value: ReactNode | null; context?: ReactNode; testId?: string };

export function KpiStrip({
  title,
  items,
  className,
  standalone = true,
}: {
  title: string;
  items: Kpi[];
  className?: string;
  standalone?: boolean;
}) {
  const Wrapper = standalone ? "section" : "div";
  return (
    <Wrapper
      aria-label={standalone ? title : undefined}
      className={cn(
        "overflow-hidden rounded-lg border border-line bg-surface shadow-xs",
        className,
      )}
    >
      {standalone ? <h2 className="sr-only">{title}</h2> : null}
      <dl className="-mt-px -ml-px grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.label}
            data-testid={item.testId}
            className="min-w-0 space-y-1 border-line border-t border-l p-4 xl:p-5"
          >
            <dt className="text-small text-fg-secondary">{item.label}</dt>
            <dd className="tabular text-fg text-metric">
              {item.value === null ? (
                <span className="font-normal text-body text-fg-tertiary tracking-normal">
                  No data
                </span>
              ) : (
                item.value
              )}
            </dd>
            {item.context ? <dd className="text-small text-fg-tertiary">{item.context}</dd> : null}
          </div>
        ))}
      </dl>
    </Wrapper>
  );
}
