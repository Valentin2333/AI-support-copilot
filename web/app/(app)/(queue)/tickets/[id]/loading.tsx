import { TicketColumn, ticketPageClasses } from "@/components/ticket/ticket-column";
import { SkeletonBlock, SkeletonRegion } from "@/components/ui/skeleton";

export default function TicketLoading() {
  return (
    <SkeletonRegion label="Loading the ticket" className={ticketPageClasses}>
      <TicketColumn
        header={
          <div className="space-y-3">
            <SkeletonBlock className="h-6 w-2/3" />
            <SkeletonBlock className="h-4 w-1/2" />
            <SkeletonBlock className="h-5 w-1/4" />
          </div>
        }
      >
        <SkeletonBlock className="h-16 w-full rounded-lg" />
        <div className="space-y-2">
          <SkeletonBlock className="h-5 w-1/3" />
          <SkeletonBlock className="h-16 w-full rounded-md" />
        </div>
      </TicketColumn>
    </SkeletonRegion>
  );
}
