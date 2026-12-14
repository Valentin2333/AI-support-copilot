import { Disclosure } from "@/components/ui/disclosure";
import { LocalTime } from "@/components/ui/local-time";
import { historyCopy } from "@/lib/documents";
import { plural } from "@/lib/format";
import type { OrderSnapshot, Ticket } from "@/lib/schemas";
import { Copy } from "./document-copy";

export function CheckHistory({ ticket, order }: { ticket: Ticket; order: OrderSnapshot | null }) {
  return (
    <div data-testid="check-history" className="border-line border-t pt-3">
      <Disclosure
        summary="Check history"
        meta={plural(ticket.history.length, "check")}
        buttonClassName="font-medium text-body text-fg"
      >
        <ol className="space-y-2 text-small text-fg">
          {ticket.history.map((event) => (
            <li key={event.id}>
              <p className="wrap-anywhere">
                <Copy parts={historyCopy(event, { documents: ticket.documents }, order)} />
              </p>
              <LocalTime iso={event.created_at} className="block text-caption text-fg-tertiary" />
            </li>
          ))}
        </ol>
      </Disclosure>
    </div>
  );
}
