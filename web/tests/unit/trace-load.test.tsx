import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AgentTrace } from "@/components/ticket/trace";
import type { TicketTrace, TraceRun } from "@/lib/schemas";
import { readIsOlderThanTicket, settleTrace, type TraceRead } from "@/lib/trace-load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const T0 = "2026-12-13T15:26:51.000Z";
const at = (ms: number) => new Date(Date.parse(T0) + ms).toISOString();

function runWith(status: string): TraceRun {
  const finished = status !== "running";
  return {
    id: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
    kind: "process",
    status,
    error_type: null,
    started_at: T0,
    duration_ms: finished ? 900 : null,
    steps: [
      {
        step: "classify",
        started_at: at(0),
        duration_ms: 300,
        status: "ok",
        error_type: null,
        llm_calls: [],
        tool_calls: [],
      },
      {
        step: "draft_reply",
        started_at: at(300),
        duration_ms: finished ? 600 : null,
        status: finished ? "ok" : "running",
        error_type: null,
        llm_calls: [],
        tool_calls: [],
      },
    ],
  };
}

function traceWith(status: string): TicketTrace {
  return {
    ticket_id: "7f1c0e8e-0000-4000-8000-000000000001",
    timings_available: true,
    runs: [runWith(status)],
    untraced_llm_calls: [],
    untraced_tool_calls: [],
    totals: {
      runs: 1,
      wall_time_ms: status === "running" ? null : 900,
      llm_calls: 0,
      llm_errors: 0,
      llm_latency_ms: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      tokens_estimated: false,
      cost_usd: 0,
      known_cost_usd: 0,
      calls_without_cost: 0,
    },
  };
}

type Failure = { kind: string };

const ok = (status: string, renderedAt: number): TraceRead<Failure> => ({
  result: { ok: true, data: traceWith(status) },
  renderedAt,
});

const failedRead = (renderedAt: number): TraceRead<Failure> => ({
  result: { ok: false, error: { kind: "unreachable" } },
  renderedAt,
});

describe("settleTrace", () => {
  it("reads once more when a running run meets a ticket that is no longer working", async () => {
    const readAgain = vi.fn(async () => ok("awaiting_approval", 2));
    const settled = await settleTrace(
      Promise.resolve(ok("running", 1)),
      "awaiting_approval",
      readAgain,
    );
    expect(readAgain).toHaveBeenCalledTimes(1);
    expect(settled.renderedAt).toBe(2);
    const html = renderToStaticMarkup(
      <AgentTrace
        trace={settled.result.ok ? settled.result.data : traceWith("running")}
        ticketStatus="awaiting_approval"
        toolCalls={[]}
        renderedAt={settled.renderedAt}
      />,
    );
    expect(html).not.toContain("Did not finish");
    expect(html).toContain("Needs approval");
  });

  it("shows Did not finish only when the newer read still has the run running", async () => {
    const readAgain = vi.fn(async () => ok("running", 2));
    const settled = await settleTrace(Promise.resolve(ok("running", 1)), "approved", readAgain);
    expect(readAgain).toHaveBeenCalledTimes(1);
    expect(settled.renderedAt).toBe(2);
    if (!settled.result.ok) throw new Error("expected a trace");
    const html = renderToStaticMarkup(
      <AgentTrace
        trace={settled.result.data}
        ticketStatus="approved"
        toolCalls={[]}
        renderedAt={settled.renderedAt}
      />,
    );
    expect(html).toContain("Did not finish");
  });

  it("shows the error of the extra read, never the older read", async () => {
    const settled = await settleTrace(Promise.resolve(ok("running", 1)), "rejected", async () =>
      failedRead(2),
    );
    expect(settled.result.ok).toBe(false);
    expect(settled.renderedAt).toBe(2);
  });

  it("does not read again while the ticket is working, or when nothing is running", async () => {
    const readAgain = vi.fn(async () => ok("awaiting_approval", 2));
    await settleTrace(Promise.resolve(ok("running", 1)), "processing", readAgain);
    await settleTrace(Promise.resolve(ok("running", 1)), "received", readAgain);
    await settleTrace(Promise.resolve(ok("awaiting_approval", 1)), "approved", readAgain);
    await settleTrace(Promise.resolve(failedRead(1)), "approved", readAgain);
    expect(readAgain).not.toHaveBeenCalled();
  });

  it("knows when a trace read is older than the ticket read", () => {
    expect(readIsOlderThanTicket(ok("running", 1), "auto_approved")).toBe(true);
    expect(readIsOlderThanTicket(ok("running", 1), "processing")).toBe(false);
    expect(readIsOlderThanTicket(ok("approved", 1), "approved")).toBe(false);
  });
});
