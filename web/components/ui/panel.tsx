import { type ReactNode, useId } from "react";
import { cn } from "./cn";

/**
 * A page section in a bordered surface panel (DESIGN 14.10, 19.2): heading, optional one-line
 * description and actions, 16 px padding. Panels are never nested.
 */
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

/**
 * The inset work panel below 1024 px (DESIGN 12.1, D-69): the page's header block sits on the
 * canvas, and its working content (the queue list, the ticket sections) in this panel, with the
 * same 8 px frame gap as the desktop panel. At 1024 px and up the queue frame's own inset panel
 * takes over, so nothing here applies.
 */
export const narrowPanelClasses =
  "max-lg:mx-2 max-lg:mb-2 max-lg:overflow-clip max-lg:rounded-lg max-lg:border max-lg:border-line max-lg:bg-surface max-lg:shadow-xs";

/** The narrow inset panel with the ticket's content padding: 16 px, 24 px from 768 px (D-69). */
export const narrowPaddedPanelClasses = `${narrowPanelClasses} max-lg:p-4 md:max-lg:p-6`;

/**
 * A ticket header block on the canvas above a narrow panel (D-69, D-75): 24 px, 32 px from
 * 768 px, so its text starts within 1 px of the panel's text (8 gap + 1 border + 16 or 24).
 */
export const narrowHeaderBlockClasses = "max-lg:px-6 max-lg:pb-4 md:max-lg:px-8";
