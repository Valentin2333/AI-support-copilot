import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTrace, traceErrorText } from "@/components/ticket/trace";
import { formatDateTime, formatTraceDuration } from "@/lib/format";
import {
  type TicketTrace,
  type TraceLLMCall,
  type TraceRun,
  type TraceStep,
  type TraceTotals,
  ticketTrace,
} from "@/lib/schemas";
import {
  barGeometry,
  callDetail,
  purposeGroupLabel,
  runDuration,
  runStatusView,
  runSummary,
  stepFacts,
  stepMeta,
  totalCost,
  traceMeta,
} from "@/lib/trace";

const T0 = "2026-12-13T15:26:51.000Z";
const at = (ms: number) => new Date(Date.parse(T0) + ms).toISOString();

function call(overrides: Partial<TraceLLMCall> = {}): TraceLLMCall {
  return {
    id: crypto.randomUUID(),
    purpose: "classify",
    model_requested: "openai/gpt-4o-mini",
    model_used: "openai/gpt-4o-mini",
    provider: null,
    attempt: 1,
    fallback_used: false,
    status: "ok",
    error_type: null,
    latency_ms: 420,
    prompt_tokens: 1200,
    completion_tokens: 80,
    total_tokens: 1280,
    tokens_estimated: false,
    cost_usd: 0.0021,
    cost_source: "price_map",
    is_mock: false,
    recorded_at: at(500),
    ...overrides,
  };
}

function step(overrides: Partial<TraceStep> = {}): TraceStep {
  return {
    step: "classify",
    started_at: at(0),
    duration_ms: 500,
    status: "ok",
    error_type: null,
    llm_calls: [],
    tool_calls: [],
    ...overrides,
  };
}

function run(overrides: Partial<TraceRun> = {}): TraceRun {
  return {
    id: crypto.randomUUID(),
    kind: "process",
    status: "awaiting_approval",
    error_type: null,
    started_at: T0,
    duration_ms: 2000,
    steps: [],
    ...overrides,
  };
}

function totals(overrides: Partial<TraceTotals> = {}): TraceTotals {
  return {
    runs: 1,
    wall_time_ms: 2000,
    llm_calls: 2,
    llm_errors: 0,
    llm_latency_ms: 900,
    prompt_tokens: 2400,
    completion_tokens: 300,
    total_tokens: 2700,
    tokens_estimated: false,
    cost_usd: 0.0042,
    known_cost_usd: 0.0042,
    calls_without_cost: 0,
    ...overrides,
  };
}

function trace(overrides: Partial<TicketTrace> = {}): TicketTrace {
  return {
    ticket_id: "7f1c0e8e-0000-4000-8000-000000000001",
    timings_available: true,
    runs: [run({ steps: [step({ llm_calls: [call(), call({ purpose: "draft" })] })] })],
    untraced_llm_calls: [],
    untraced_tool_calls: [],
    totals: totals(),
    ...overrides,
  };
}

describe("formatTraceDuration", () => {
  it("covers every band", () => {
    expect(formatTraceDuration(0)).toBe("<1 ms");
    expect(formatTraceDuration(0.4)).toBe("<1 ms");
    expect(formatTraceDuration(1)).toBe("1 ms");
    expect(formatTraceDuration(999)).toBe("999 ms");
    expect(formatTraceDuration(1000)).toBe("1.0 s");
    expect(formatTraceDuration(2440)).toBe("2.4 s");
    expect(formatTraceDuration(59_940)).toBe("59.9 s");
    expect(formatTraceDuration(59_960)).toBe("1 min 00 s");
    expect(formatTraceDuration(60_000)).toBe("1 min 00 s");
    expect(formatTraceDuration(65_000)).toBe("1 min 05 s");
    expect(formatTraceDuration(754_000)).toBe("12 min 34 s");
  });

  it("prefixes offsets and clamps negatives", () => {
    expect(formatTraceDuration(23, true)).toBe("+23 ms");
    expect(formatTraceDuration(0, true)).toBe("+<1 ms");
    expect(formatTraceDuration(-5)).toBe("<1 ms");
  });

  it("shows seconds in run start times when asked", () => {
    expect(formatDateTime(T0, "UTC", true)).toBe("13 Dec 2026, 15:26:51 UTC");
    expect(formatDateTime(T0, "UTC")).toBe("13 Dec 2026, 15:26 UTC");
  });
});

describe("barGeometry", () => {
  it("places a step by its offset and duration within the run", () => {
    const r = run({ duration_ms: 1000 });
    expect(barGeometry(r, step({ started_at: at(250), duration_ms: 500 }))).toEqual({
      start: 0.25,
      width: 0.5,
    });
  });

  it("uses the largest step end for a running run", () => {
    const steps = [
      step({ started_at: at(0), duration_ms: 100 }),
      step({ started_at: at(300), duration_ms: 100 }),
    ];
    const r = run({ status: "running", duration_ms: null, steps });
    expect(barGeometry(r, steps[0] as TraceStep)).toEqual({ start: 0, width: 0.25 });
    expect(barGeometry(r, steps[1] as TraceStep)).toEqual({ start: 0.75, width: 0.25 });
  });

  it("handles a zero-length run without dividing by zero", () => {
    const s = step({ started_at: at(0), duration_ms: 0 });
    const r = run({ duration_ms: 0, steps: [s] });
    expect(barGeometry(r, s)).toEqual({ start: 0, width: 0 });
  });

  it("clamps steps that start before the run or end past it", () => {
    const r = run({ duration_ms: 1000 });
    expect(barGeometry(r, step({ started_at: at(-50), duration_ms: 100 }))).toEqual({
      start: 0,
      width: 0.1,
    });
    const late = barGeometry(r, step({ started_at: at(5000), duration_ms: 400 }));
    expect(late.start).toBe(0.99);
    expect(late.width).toBeCloseTo(0.01);
    const long = barGeometry(r, step({ started_at: at(800), duration_ms: 900 }));
    expect(long.start).toBe(0.8);
    expect(long.width).toBeCloseTo(0.2);
  });
});

describe("runSummary", () => {
  it("names the slowest and the costliest step", () => {
    const r = run({
      duration_ms: 2400,
      steps: [
        step({ step: "classify", duration_ms: 400, llm_calls: [call({ cost_usd: 0.001 })] }),
        step({ step: "lookup_order", duration_ms: 30 }),
        step({ step: "draft_reply", duration_ms: 1800, llm_calls: [call({ cost_usd: 0.003 })] }),
      ],
    });
    expect(runSummary(r)).toBe(
      "3 steps in 2.4 s. Slowest step: Draft reply, 1.8 s. Highest cost: Draft reply, $0.0030.",
    );
  });

  it("leaves out the cost when every step cost nothing, and names a failure and a pause", () => {
    const r = run({
      status: "failed",
      error_type: "TimeoutError",
      duration_ms: 900,
      steps: [
        step({ step: "classify", duration_ms: 300, llm_calls: [call({ cost_usd: 0 })] }),
        step({
          step: "draft_reply",
          status: "error",
          error_type: "TimeoutError",
          duration_ms: 600,
        }),
        step({ step: "human_approval", status: "interrupted", duration_ms: 0 }),
      ],
    });
    expect(runSummary(r)).toBe(
      "3 steps in 900 ms. Slowest step: Draft reply, 600 ms. Failed at Draft reply: TimeoutError. Paused at Human approval for a person's decision.",
    );
  });

  it("reads 'so far' while running and shows unknown steps raw", () => {
    const r = run({ status: "running", duration_ms: null, steps: [step({ step: "rerank" })] });
    expect(runSummary(r)).toBe("1 step so far. Slowest step: rerank, 500 ms.");
    expect(runSummary(run({ status: "running", duration_ms: null }))).toBe(
      "No steps recorded yet.",
    );
  });
});

describe("cost wording", () => {
  it("shows a known total", () => {
    expect(totalCost(totals(), [call()])).toEqual({
      text: "$0.0042",
      caption: null,
      unknown: false,
    });
    expect(
      totalCost(totals({ cost_usd: 0, known_cost_usd: 0 }), [call({ cost_usd: 0 })]).text,
    ).toBe("$0.00");
  });

  it("gives a lower bound from known_cost_usd when some prices are unknown", () => {
    const result = totalCost(
      totals({ cost_usd: null, known_cost_usd: 0.0021, calls_without_cost: 1 }),
      [call(), call({ cost_usd: null })],
    );
    expect(result).toEqual({
      text: "at least $0.0021",
      caption: "1 call had no known price",
      unknown: false,
    });
  });

  it("sums the known per-call costs when known_cost_usd is absent", () => {
    const result = totalCost(
      totals({ cost_usd: null, known_cost_usd: undefined, calls_without_cost: 2 }),
      [
        call({ cost_usd: 0.001 }),
        call({ cost_usd: 0.002 }),
        call({ cost_usd: null }),
        call({ cost_usd: null }),
      ],
    );
    expect(result.text).toBe("at least $0.0030");
    expect(result.caption).toBe("2 calls had no known price");
  });

  it("says Unknown when no call has a known price", () => {
    const result = totalCost(totals({ cost_usd: null, known_cost_usd: 0, calls_without_cost: 2 }), [
      call({ cost_usd: null }),
      call({ cost_usd: null }),
    ]);
    expect(result).toEqual({
      text: "Unknown",
      caption: "2 calls had no known price",
      unknown: true,
    });
  });

  it("writes an unknown per-call price as words, never $0", () => {
    const detail = callDetail(
      call({ cost_usd: null, provider: "openrouter", model_used: "b", model_requested: "a" }),
    );
    expect(detail.cost).toBeNull();
    expect(detail.after).toBe(" · asked for a · via openrouter");
    expect(callDetail(call({ prompt_tokens: null, completion_tokens: null })).before).toBe(
      "420 ms · no token count · ",
    );
    expect(callDetail(call({ tokens_estimated: true })).before).toBe(
      "420 ms · 1,200 prompt + 80 completion tokens (estimated) · ",
    );
  });
});

describe("traceMeta", () => {
  it("summarises recorded runs", () => {
    expect(traceMeta(trace(), "awaiting_approval")).toBe(
      "1 run · 2 LLM calls · $0.0042 · 2.0 s agent time",
    );
    expect(
      traceMeta(
        trace({ totals: totals({ runs: 2, llm_errors: 1, wall_time_ms: null }) }),
        "failed",
      ),
    ).toBe("2 runs · 2 LLM calls · $0.0042 · 1 failed attempt");
  });

  it("reports a running run only while the ticket is working", () => {
    const running = trace({ runs: [run({ status: "running", duration_ms: null })] });
    expect(traceMeta(running, "processing")).toBe("Running · 2 LLM calls so far");
    expect(traceMeta(running, "failed")).toMatch(/^1 run · 2 LLM calls/);
  });

  it("covers old tickets, lower-bound costs and empty traces", () => {
    const old = trace({
      timings_available: false,
      runs: [],
      untraced_llm_calls: [{ purpose: "classify", step: "classify", llm_calls: [call()] }],
      totals: totals({
        runs: 0,
        wall_time_ms: null,
        llm_calls: 1,
        cost_usd: null,
        known_cost_usd: 0.0021,
        calls_without_cost: 1,
      }),
    });
    expect(traceMeta(old, "approved")).toBe("1 LLM call · at least $0.0021 · no timeline");
    const empty = trace({
      runs: [],
      totals: totals({ runs: 0, llm_calls: 0, wall_time_ms: null }),
    });
    expect(traceMeta(empty, "received")).toBe("No runs yet");
  });
});

describe("run status and steps", () => {
  it("maps known run statuses and keeps unknown ones raw", () => {
    expect(runStatusView(run({ status: "failed" }), "failed")).toMatchObject({ label: "Failed" });
    expect(runStatusView(run({ status: "running" }), "processing")).toMatchObject({
      label: "Running",
      icon: "CircleNotch",
    });
    expect(runStatusView(run({ status: "running" }), "approved")).toMatchObject({
      label: "Did not finish",
      tone: "attention",
    });
    expect(runStatusView(run({ status: "cancelled" }), "received")).toMatchObject({
      label: "Stopped before it finished",
    });
    expect(runStatusView(run({ status: "paused_forever" }), "approved")).toEqual({
      kind: "raw",
      value: "paused_forever",
    });
    expect(runDuration(run({ status: "running", duration_ms: null }), "approved")).toBe(
      "No end recorded",
    );
    expect(runDuration(run({ status: "running", duration_ms: null }), "processing")).toBeNull();
  });

  it("counts calls, retries and failed attempts per step", () => {
    const s = step({
      llm_calls: [
        call({ status: "timeout", cost_usd: null }),
        call({ attempt: 2, fallback_used: true, cost_usd: 0.002 }),
      ],
      tool_calls: [
        {
          tool: "lookup_order",
          started_at: at(10),
          duration_ms: 12,
          status: "ok",
          error_type: null,
        },
      ],
    });
    const facts = stepFacts(s);
    expect(facts).toMatchObject({
      logicalCalls: 1,
      attempts: 2,
      failedAttempts: 1,
      fallback: true,
    });
    expect(stepMeta(facts)).toEqual(["1 LLM call", "1 tool call", "$0.0020", "2 attempts"]);
  });

  it("labels calls without a step", () => {
    expect(purposeGroupLabel("draft", "draft_reply")).toBe("Draft · Draft reply");
    expect(purposeGroupLabel("judge", null)).toBe("Eval judge · outside the agent");
    expect(purposeGroupLabel("rerank", null)).toBe("rerank · outside the agent");
  });
});

describe("schema", () => {
  it("accepts unknown enum strings instead of failing the section", () => {
    const parsed = ticketTrace.safeParse(
      trace({
        runs: [
          run({
            kind: "replay",
            status: "paused_forever",
            steps: [
              step({ step: "rerank", status: "skipped", llm_calls: [call({ purpose: "rerank" })] }),
            ],
          }),
        ],
      }),
    );
    expect(parsed.success).toBe(true);
  });

  it("accepts a trace from an API without known_cost_usd", () => {
    const { known_cost_usd: _, ...older } = totals();
    expect(ticketTrace.safeParse(trace({ totals: older as TraceTotals })).success).toBe(true);
  });
});

describe("AgentTrace", () => {
  const render = (value: TicketTrace, status: Parameters<typeof AgentTrace>[0]["ticketStatus"]) =>
    renderToStaticMarkup(<AgentTrace trace={value} ticketStatus={status} toolCalls={[]} />);

  it("is collapsed by default and open on a failed ticket, with the failed step expanded", () => {
    const failed = trace({
      runs: [
        run({
          status: "failed",
          error_type: "TimeoutError",
          steps: [
            step({
              step: "draft_reply",
              status: "error",
              error_type: "TimeoutError",
              llm_calls: [call({ status: "timeout", purpose: "draft" })],
            }),
          ],
        }),
      ],
    });
    const collapsed = render(failed, "approved");
    expect(collapsed).toContain('aria-expanded="false"');
    const open = render(failed, "failed");
    expect(open).toMatch(/<h2[^>]*><button[^>]*aria-expanded="true"/);
    expect(open).toContain('Failed: <span class="font-mono">TimeoutError</span>');
    expect(open).toContain("Failed at Draft reply: TimeoutError.");
    expect(open).toMatch(/data-testid="trace-step-detail"(?![^>]*hidden)/);
  });

  it("renders unknown step names, kinds and statuses raw", () => {
    const html = render(
      trace({
        runs: [
          run({ kind: "replay", status: "paused_forever", steps: [step({ step: "rerank" })] }),
        ],
      }),
      "failed",
    );
    expect(html).toContain('Run 1 · <span class="font-mono">replay</span>');
    expect(html).toContain(">paused_forever</span>");
    expect(html).toContain(">rerank</span>");
  });

  it("falls back to a grouped call list for old tickets", () => {
    const html = render(
      trace({
        timings_available: false,
        runs: [],
        untraced_llm_calls: [
          { purpose: "classify", step: "classify", llm_calls: [call()] },
          { purpose: "judge", step: null, llm_calls: [call({ purpose: "judge", cost_usd: null })] },
        ],
        untraced_tool_calls: [{ tool: "lookup_order", step: "lookup_order" }],
        totals: totals({ runs: 0, wall_time_ms: null }),
      }),
      "failed",
    );
    expect(html).toContain(
      "processed before the agent recorded its steps, so there is no timeline",
    );
    expect(html).toContain("Calls without a step");
    expect(html).toContain("Classify · Classify");
    expect(html).toContain("Eval judge · outside the agent");
    expect(html).toContain("unknown price");
    expect(html).toContain('Look up order (<span class="font-mono">lookup_order</span>)');
    expect(html).not.toContain('data-testid="trace-run"');
    expect(html).toContain("No data");
  });

  it("shows the empty state", () => {
    const html = render(
      trace({ runs: [], totals: totals({ runs: 0, llm_calls: 0, wall_time_ms: null }) }),
      "failed",
    );
    expect(html).toContain("No runs yet");
    expect(html).toContain("The agent has not worked on this ticket yet.");
  });

  it("hides older runs behind a button when there are more than three", () => {
    const runs = [1, 2, 3, 4, 5].map((n) => run({ kind: n === 1 ? "process" : "reprocess" }));
    const html = render(trace({ runs }), "failed");
    expect(html).toContain("Show 2 earlier runs");
    expect(html).toContain("Run 5 · Reprocessing");
  });

  it("names the error cause", () => {
    expect(traceErrorText("unavailable")).toBe(
      "The agent trace could not be loaded. The database is unavailable.",
    );
    expect(traceErrorText("invalid_response")).toBe("The agent trace could not be loaded.");
  });
});
