import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadError } from "@/components/states/load-error";
import { ticketPageClasses } from "@/components/ticket/ticket-column";
import { TicketWorkspace } from "@/components/ticket/ticket-workspace";
import {
  AgentTrace,
  AgentTraceError,
  AgentTraceSkeleton,
  TraceErrorBoundary,
} from "@/components/ticket/trace";
import { narrowPaddedPanelClasses } from "@/components/ui/panel";
import { orderSnapshot, type TicketStatus, type ToolCall } from "@/lib/schemas";
import type { ApiFailure } from "@/lib/server/api";
import {
  autoApproveThreshold,
  getTicket,
  getTicketTrace,
  readDashboardConfig,
} from "@/lib/server/data";
import { requireSession } from "@/lib/server/session";
import { settleTrace, type TraceRead } from "@/lib/trace-load";
import TicketNotFound from "./not-found";

type Props = { params: Promise<{ id: string }> };

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSession();
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) return { title: "Ticket not found" };
  const result = await getTicket(id);
  if (!result.ok)
    return { title: result.error.kind === "not_found" ? "Ticket not found" : "Ticket" };
  return { title: `${result.data.subject || "(no subject)"} · Ticket` };
}

export default async function TicketPage({ params }: Props) {
  await requireSession();
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const tracePromise = loadTrace(id);
  const [result, config] = await Promise.all([getTicket(id), readDashboardConfig()]);
  if (!result.ok) {
    if (result.error.kind === "not_found") return <TicketNotFound />;
    return (
      <div className={ticketPageClasses}>
        <h1 className="sr-only">Ticket</h1>
        <div data-testid="ticket-panel" className={narrowPaddedPanelClasses}>
          <LoadError kind={result.error.kind} className="max-w-reading" />
        </div>
      </div>
    );
  }
  const ticket = result.data;
  const parsedOrder = ticket.order_snapshot ? orderSnapshot.safeParse(ticket.order_snapshot) : null;
  return (
    <TicketWorkspace
      key={ticket.id}
      ticket={ticket}
      order={parsedOrder?.success ? parsedOrder.data : null}
      snapshotPresent={ticket.order_snapshot !== null}
      threshold={autoApproveThreshold(config)}
      demoMode={config?.demo_mode ?? false}
      budget={config?.llm_budget ?? null}
      limits={config?.attachments ?? null}
      trace={
        <Suspense fallback={<AgentTraceSkeleton />}>
          <TraceSlot
            id={ticket.id}
            loaded={tracePromise}
            status={ticket.status}
            toolCalls={ticket.tool_calls}
          />
        </Suspense>
      }
    />
  );
}

type LoadedTrace = TraceRead<ApiFailure>;

async function loadTrace(id: string): Promise<LoadedTrace> {
  const result = await getTicketTrace(id);
  return { result, renderedAt: Date.now() };
}

async function TraceSlot({
  id,
  loaded,
  status,
  toolCalls,
}: {
  id: string;
  loaded: Promise<LoadedTrace>;
  status: TicketStatus;
  toolCalls: ToolCall[];
}) {
  const { result, renderedAt } = await settleTrace(loaded, status, () => loadTrace(id));
  if (!result.ok) return <AgentTraceError ticketId={id} kind={result.error.kind} />;
  return (
    <TraceErrorBoundary ticketId={id} resetKey={renderedAt}>
      <AgentTrace
        trace={result.data}
        ticketStatus={status}
        toolCalls={toolCalls}
        renderedAt={renderedAt}
      />
    </TraceErrorBoundary>
  );
}
