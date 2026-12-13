import { type ReactNode, useId } from "react";
import { cn } from "./cn";

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  headingLevel = 2,
  testId,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
  testId?: string;
}) {
  const id = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className={cn(
        "min-w-0 space-y-3 rounded-lg border border-line bg-surface p-4 shadow-xs",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <Heading id={id} className="text-heading">
            {title}
          </Heading>
          {description ? <p className="text-small text-fg-secondary">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export const narrowPanelClasses =
  "max-lg:mx-2 max-lg:mb-2 max-lg:overflow-clip max-lg:rounded-lg max-lg:border max-lg:border-line max-lg:bg-surface max-lg:shadow-xs";

export const narrowPaddedPanelClasses = `${narrowPanelClasses} max-lg:p-4 md:max-lg:p-6`;

export const narrowHeaderBlockClasses = "max-lg:px-6 max-lg:pb-4 md:max-lg:px-8";
