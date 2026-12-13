import type { ReactNode } from "react";
import { narrowHeaderBlockClasses, narrowPaddedPanelClasses } from "@/components/ui/panel";

export const ticketPageClasses = "pt-6 lg:px-6 lg:pb-6 xl:px-8";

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
