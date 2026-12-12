import type { ReactNode } from "react";
import { narrowHeaderBlockClasses, narrowPaddedPanelClasses } from "@/components/ui/panel";

/** Page padding of the ticket route: from 1024 px the queue frame's work panel holds it. */
export const ticketPageClasses = "pt-6 lg:px-6 lg:pb-6 xl:px-8";

/**
 * The one-column ticket layout (DESIGN 12.1, 12.3, D-69). Below 1024 px the header sits on the
 * canvas and the sections in an inset panel; from 1024 px both share the work panel, one
 * reading column wide, as before. The loading skeleton uses the same split.
 */
export function TicketColumn({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="lg:max-w-reading lg:space-y-6 xl:mx-auto">
      <div className={narrowHeaderBlockClasses}>
        <div className="mx-auto max-w-reading">{header}</div>
      </div>
      <div data-testid="ticket-panel" className={narrowPaddedPanelClasses}>
        <div className="mx-auto max-w-reading space-y-6">{children}</div>
      </div>
    </div>
  );
}
