import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { PageTitle } from "@/components/shell/page-title";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { narrowHeaderBlockClasses, narrowPaddedPanelClasses } from "@/components/ui/panel";

/**
 * Ticket not found (DESIGN 20.3, D-30, D-48, D-49). It carries the page's h1: after client
 * navigation focus lands on it (DESIGN 22.2). `resetSentence` only when the API reports demo
 * mode and its reset time. Below 1024 px the title sits on the canvas and the message in an
 * inset panel (D-69).
 */
export function TicketNotFoundView({ resetSentence }: { resetSentence: string | null }) {
  return (
    <div
      className="pt-10 lg:max-w-reading lg:space-y-3 lg:px-6 lg:pb-10 xl:px-8"
      data-testid="ticket-not-found"
    >
      <div className={narrowHeaderBlockClasses}>
        <PageTitle className="text-title">Ticket not found</PageTitle>
      </div>
      <div data-testid="ticket-panel" className={cn(narrowPaddedPanelClasses, "space-y-3")}>
        <p className="text-body text-fg-secondary">
          There is no ticket with this id. Check the link, or go back to the inbox.
          {resetSentence ? ` ${resetSentence}` : null}
        </p>
        <ButtonLink href="/inbox" icon={<ArrowLeft size={16} aria-hidden="true" />}>
          Back to inbox
        </ButtonLink>
      </div>
    </div>
  );
}
