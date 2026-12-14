import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  AgentTrace,
  AgentTraceError,
  RENDER_ERROR_CAUSE,
  TraceErrorBoundary,
  traceErrorText,
} from "@/components/ticket/trace";
import { loadErrorCopy } from "@/lib/error-copy";
import { formatDateTime, formatTraceDuration, formatUsd, formatUsdLowerBound } from "@/lib/format";
import {
  type TicketStatus,
  type TicketTrace,
  type TraceLLMCall,
  type TraceRun,
  type TraceStep,
  type TraceTotals,
  ticketTrace,
} from "@/lib/schemas";
import {
  attemptCost,
  barGeometry,
  callDetailItems,
  lookedUpMeta,
  purposeGroupLabel,
  runDuration,
  runErrorText,
  runScale,
  runStatusView,
  runSummary,
  stepCost,
  stepFacts,
  stepMeta,
  stepState,
  totalCost,
  traceMeta,
} from "@/lib/trace";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const T0 = "2026-12-13T15:26:51.000Z";
const at = (ms: number) => new Date(Date.parse(T0) + ms).toISOString();
const texts = (items: { text: string }[]) => items.map((item) => item.text);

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

const runningRun = (steps: TraceStep[]) => run({ status: "running", duration_ms: null, steps });
const runningStep = (offset: number) =>
  step({ step: "draft_reply", status: "running", duration_ms: null, started_at: at(offset) });

describe("formatTraceDuration", () => {
  it("covers every band", () => {
    expect(formatTraceDuration(0)).toBe("<1 ms");
    expect(formatTraceDuration(1)).toBe("1 ms");
    expect(formatTraceDuration(999)).toBe("999 ms");
    expect(formatTraceDuration(1000)).toBe("1.0 s");
    expect(formatTraceDuration(2440)).toBe("2.4 s");
    expect(formatTraceDuration(59_940)).toBe("59.9 s");
    expect(formatTraceDuration(59_960)).toBe("1 min 00 s");
    expect(formatTraceDuration(65_000)).toBe("1 min 05 s");
    expect(formatTraceDuration(754_000)).toBe("12 min 34 s");
  });

  it("prefixes offsets and clamps negatives", () => {
    expect(formatTraceDuration(23, true)).toBe("+23 ms");
    expect(formatTraceDuration(-5)).toBe("<1 ms");
  });

  it("shows seconds in run start times when asked", () => {
    expect(formatDateTime(T0, "UTC", true)).toBe("13 Dec 2026, 15:26:51 UTC");
    expect(formatDateTime(T0, "UTC")).toBe("13 Dec 2026, 15:26 UTC");
  });
});

describe("formatUsd", () => {
  it("never shows a positive cost as $0.0000", () => {
    expect(formatUsd(0.0000011)).toBe("<$0.0001");
    expect(formatUsd(0.000049)).toBe("<$0.0001");
    expect(formatUsd(0.00005)).toBe("$0.0001");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsdLowerBound(0.0000011)).toBe("more than $0");
    expect(formatUsdLowerBound(0.0021)).toBe("at least $0.0021");
  });
});

describe("barGeometry", () => {
  it("places a finished step by its offset and duration within the run", () => {
    const r = run({ duration_ms: 1000 });
    expect(barGeometry(r, step({ started_at: at(250), duration_ms: 500 }), "approved")).toEqual({
      start: 0.25,
      width: 0.5,
    });
  });

  it("handles a zero-length run without dividing by zero", () => {
    const s = step({ started_at: at(0), duration_ms: 0 });
    expect(barGeometry(run({ duration_ms: 0, steps: [s] }), s, "approved")).toEqual({
      start: 0,
      width: 0,
    });
  });

  it("clamps steps that start before the run or end past it", () => {
    const r = run({ duration_ms: 1000 });
    expect(barGeometry(r, step({ started_at: at(-50), duration_ms: 100 }), "approved")).toEqual({
      start: 0,
      width: 0.1,
    });
    const late = barGeometry(r, step({ started_at: at(5000), duration_ms: 400 }), "approved");
    expect(late.start).toBe(0.99);
    expect(late.width).toBeCloseTo(0.01);
  });

  it("scales a live run to the server's render time and runs a running step to the end", () => {
    const finished = step({ started_at: at(0), duration_ms: 100 });
    const live = runningStep(200);
    const r = runningRun([finished, live]);
    expect(runScale(r, "processing", Date.parse(T0) + 400)).toBe(400);
    expect(barGeometry(r, finished, "processing", Date.parse(T0) + 400)).toEqual({
      start: 0,
      width: 0.25,
    });
    expect(barGeometry(r, live, "processing", Date.parse(T0) + 400)).toEqual({
      start: 0.5,
      width: 0.5,
    });
  });

  it("never lets clock skew push a running bar off the track", () => {
    const live = runningStep(300);
    const r = runningRun([step({ duration_ms: 100 }), live]);
    expect(runScale(r, "processing", Date.parse(T0) + 50)).toBe(301);
    const geometry = barGeometry(r, live, "processing", Date.parse(T0) + 50);
    expect(geometry.start).toBeLessThan(1);
    expect(geometry.start + geometry.width).toBe(1);
  });

  it("draws a step that did not finish as a tick at its start", () => {
    const stuck = runningStep(200);
    const r = runningRun([step({ duration_ms: 100 }), stuck]);
    expect(stepState(r, stuck, "failed")).toBe("unfinished");
    expect(barGeometry(r, stuck, "failed")).toEqual({ start: 0.99, width: 0 });
  });

  it("places a did-not-finish tick on the run's last recorded time, never the live scale", () => {
    const stuck = runningStep(50);
    const r = runningRun([step({ duration_ms: 100 }), stuck]);
    expect(runScale(r, "awaiting_approval", Date.parse(T0) + 60_000)).toBe(100);
    expect(barGeometry(r, stuck, "awaiting_approval", Date.parse(T0) + 60_000)).toEqual({
      start: 0.5,
      width: 0,
    });
    const abandoned = step({
      step: "draft_reply",
      status: "error",
      error_type: "Abandoned",
      duration_ms: 0,
      started_at: at(893),
    });
    const closed = run({
      status: "failed",
      error_type: "Abandoned",
      duration_ms: 1000,
      steps: [step({ duration_ms: 400 }), abandoned],
    });
    expect(barGeometry(closed, abandoned, "approved", Date.parse(T0) + 60_000)).toEqual({
      start: 0.893,
      width: 0,
    });
  });

  it("ignores steps with no recorded end when it scales a run without a duration", () => {
    const stuck = runningStep(900);
    const r = runningRun([step({ duration_ms: 300 }), stuck]);
    expect(runScale(r, "approved")).toBe(300);
    expect(barGeometry(r, stuck, "approved").start).toBe(0.99);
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
    expect(runSummary(r, "approved")).toBe(
      "3 steps in 2.4 s. Slowest step: Draft reply, 1.8 s. Highest cost: Draft reply, $0.0030.",
    );
  });

  it("names a failure and a pause and skips a $0 cost", () => {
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
    expect(runSummary(r, "failed")).toBe(
      "3 steps in 900 ms. Slowest step: Draft reply, 600 ms. Failed at Draft reply: TimeoutError. Paused at Human approval for a person's decision.",
    );
  });

  it("describes a live run and keeps the running step out of slowest and cost", () => {
    const r = runningRun([
      step({ step: "classify", duration_ms: 300, llm_calls: [call({ cost_usd: 0.001 })] }),
      { ...runningStep(400), llm_calls: [call({ cost_usd: 0.5 })] },
    ]);
    expect(runSummary(r, "processing")).toBe(
      "1 step finished so far. Draft reply is running. Slowest step: Classify, 300 ms. Highest cost: Classify, $0.0010.",
    );
    expect(runSummary(runningRun([]), "processing")).toBe("No steps recorded yet.");
  });

  it("says a run did not finish, never 'so far', for running and Abandoned runs", () => {
    const stuck = runningRun([step({ duration_ms: 120 }), runningStep(200)]);
    expect(runSummary(stuck, "awaiting_approval")).toBe(
      "2 steps recorded before it stopped. Slowest step: Classify, 120 ms.",
    );
    const abandoned = run({
      status: "failed",
      error_type: "Abandoned",
      duration_ms: 0,
      steps: [step({ step: "draft_reply", status: "error", error_type: "Abandoned" })],
    });
    expect(runSummary(abandoned, "approved")).toBe("1 step recorded before it stopped.");
  });

  it("uses known costs and names steps with unknown prices", () => {
    const r = run({
      duration_ms: 1000,
      steps: [
        step({ step: "classify", duration_ms: 100, llm_calls: [call({ cost_usd: null })] }),
        step({
          step: "draft_reply",
          duration_ms: 800,
          llm_calls: [call({ cost_usd: 0.003 }), call({ cost_usd: null, attempt: 2 })],
        }),
      ],
    });
    expect(runSummary(r, "approved")).toBe(
      "2 steps in 1.0 s. Slowest step: Draft reply, 800 ms. Highest known cost: Draft reply, at least $0.0030. Price unknown for: Classify, Draft reply.",
    );
    const onlyUnknown = run({
      steps: [step({ llm_calls: [call({ cost_usd: null })] })],
    });
    expect(runSummary(onlyUnknown, "approved")).toBe(
      "1 step in 2.0 s. Slowest step: Classify, 500 ms. Price unknown for: Classify.",
    );
  });

  it("shows unknown step names raw", () => {
    expect(runSummary(run({ steps: [step({ step: "rerank" })] }), "approved")).toBe(
      "1 step in 2.0 s. Slowest step: rerank, 500 ms.",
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
  });

  it("gives a lower bound from known_cost_usd", () => {
    expect(
      totalCost(totals({ cost_usd: null, known_cost_usd: 0.0021, calls_without_cost: 1 }), []),
    ).toEqual({ text: "at least $0.0021", caption: "1 call had no known price", unknown: false });
    expect(
      totalCost(totals({ cost_usd: null, known_cost_usd: 0.000001, calls_without_cost: 1 }), [])
        .text,
    ).toBe("more than $0");
  });

  it("sums the known per-call costs when known_cost_usd is absent", () => {
    const result = totalCost(
      totals({ cost_usd: null, known_cost_usd: undefined, calls_without_cost: 2 }),
      [call({ cost_usd: 0.001 }), call({ cost_usd: 0.002 }), call({ cost_usd: null })],
    );
    expect(result.text).toBe("at least $0.0030");
  });

  it("says Unknown when known_cost_usd is 0", () => {
    expect(
      totalCost(totals({ cost_usd: null, known_cost_usd: 0, calls_without_cost: 2 }), []),
    ).toEqual({ text: "Unknown", caption: "2 calls had no known price", unknown: true });
  });

  it("separates unknown prices from failed attempts nothing answered", () => {
    expect(attemptCost(call())).toBe("$0.0021");
    expect(attemptCost(call({ cost_usd: null }))).toBe("unknown price");
    expect(
      attemptCost(
        call({ cost_usd: null, status: "error", completion_tokens: null, prompt_tokens: 5 }),
      ),
    ).toBe("unknown price");
    expect(
      attemptCost(
        call({ cost_usd: null, status: "timeout", prompt_tokens: null, completion_tokens: null }),
      ),
    ).toBe("no charge recorded");
  });

  it("lists attempt details as items", () => {
    expect(
      callDetailItems(
        call({ cost_usd: null, provider: "openrouter", model_used: "b", model_requested: "a" }),
      ),
    ).toEqual([
      "420 ms",
      "1,200 prompt + 80 completion tokens",
      "unknown price",
      "asked for a",
      "via openrouter",
    ]);
    expect(callDetailItems(call({ prompt_tokens: null, completion_tokens: null }))[1]).toBe(
      "no token count",
    );
  });
});

describe("traceMeta", () => {
  it("counts calls, not attempts", () => {
    expect(traceMeta(trace(), "awaiting_approval").join(" · ")).toBe(
      "1 run · 2 LLM calls · $0.0042 · 2.0 s agent time",
    );
    const retried = trace({
      runs: [
        run({ steps: [step({ llm_calls: [call({ status: "timeout" }), call({ attempt: 2 })] })] }),
      ],
      totals: totals({ runs: 2, llm_errors: 1, wall_time_ms: null }),
    });
    expect(traceMeta(retried, "failed").join(" · ")).toBe(
      "2 runs · 1 LLM call · $0.0042 · 1 failed attempt",
    );
  });

  it("reports a running run only while the ticket is working", () => {
    const running = trace({ runs: [runningRun([step({ llm_calls: [call()] })])] });
    expect(traceMeta(running, "processing")).toEqual(["Running", "1 LLM call so far"]);
    expect(traceMeta(running, "failed")[0]).toBe("1 run");
  });

  it("covers old tickets, lookups only and empty traces", () => {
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
    expect(traceMeta(old, "approved")).toEqual(["1 LLM call", "at least $0.0021", "no timeline"]);
    const lookupsOnly = trace({
      timings_available: false,
      runs: [],
      untraced_tool_calls: [
        { tool: "lookup_order", step: "lookup_order" },
        { tool: "search_policies", step: "search_policies" },
      ],
      totals: totals({ runs: 0, llm_calls: 0, wall_time_ms: null }),
    });
    expect(traceMeta(lookupsOnly, "approved")).toEqual(["2 lookups", "no timeline"]);
    const empty = trace({
      runs: [],
      totals: totals({ runs: 0, llm_calls: 0, wall_time_ms: null }),
    });
    expect(traceMeta(empty, "received")).toEqual(["No runs yet"]);
  });
});

describe("run status and steps", () => {
  it("maps run statuses, Did not finish and unknown values", () => {
    expect(runStatusView(run({ status: "failed" }), "failed")).toMatchObject({ label: "Failed" });
    expect(runStatusView(run({ status: "running" }), "processing")).toMatchObject({
      label: "Running",
      icon: "CircleNotch",
    });
    expect(runStatusView(run({ status: "running" }), "approved")).toMatchObject({
      label: "Did not finish",
      tone: "attention",
    });
    const abandoned = run({ status: "failed", error_type: "Abandoned", duration_ms: 0 });
    expect(runStatusView(abandoned, "approved")).toMatchObject({ label: "Did not finish" });
    expect(runDuration(abandoned, "approved")).toBe("No end recorded");
    expect(runErrorText(abandoned, "approved")).toBeNull();
    expect(runErrorText(run({ status: "failed", error_type: "LLMError" }), "failed")).toBe(
      "LLMError",
    );
    expect(runStatusView(run({ status: "cancelled" }), "received")).toMatchObject({
      label: "Stopped before it finished",
    });
    expect(runStatusView(run({ status: "paused_forever" }), "approved")).toEqual({
      kind: "raw",
      value: "paused_forever",
    });
    expect(runDuration(run({ status: "running", duration_ms: null }), "processing")).toBeNull();
  });

  it("orders the step meta and counts calls, attempts and failures", () => {
    const s = step({
      llm_calls: [
        call({ status: "timeout", cost_usd: null, prompt_tokens: null, completion_tokens: null }),
        call({ attempt: 2, fallback_used: true, cost_usd: 0.002 }),
      ],
      tool_calls: [
        {
          tool: "lookup_order",
          started_at: at(10),
          duration_ms: 12,
          status: "error",
          error_type: "OrdersApiTimeout",
        },
        {
          tool: "lookup_order",
          started_at: at(30),
          duration_ms: 12,
          status: "ok",
          error_type: null,
        },
      ],
    });
    const meta = stepMeta(stepFacts(s), "ok");
    expect(texts(meta)).toEqual([
      "1 LLM call",
      "2 attempts",
      "1 failed attempt",
      "fallback model",
      "2 tool calls",
      "1 failed tool call",
      "$0.0020",
    ]);
    expect(meta.filter((item) => item.warning).map((item) => item.text)).toEqual([
      "1 failed attempt",
      "1 failed tool call",
    ]);
    expect(texts(stepMeta(stepFacts(s), "error"))).not.toContain("1 failed attempt");
  });

  it("words step costs with unknown prices and running counts", () => {
    const facts = (calls: TraceLLMCall[]) => stepFacts(step({ llm_calls: calls }));
    expect(stepCost(facts([call({ cost_usd: 0 })]))).toBeNull();
    expect(stepCost(facts([call({ cost_usd: 0.001 }), call({ cost_usd: null })]))).toBe(
      "at least $0.0010",
    );
    expect(stepCost(facts([call({ cost_usd: null })]))).toBe("cost unknown");
    expect(texts(stepMeta(facts([call()]), "running"))).toEqual(["1 LLM call so far", "$0.0021"]);
  });

  it("adds 'so far' to the first count of a running step only", () => {
    const live = stepFacts(
      step({
        status: "running",
        duration_ms: null,
        llm_calls: [
          call({
            status: "error",
            error_type: "RateLimitError",
            cost_usd: null,
            prompt_tokens: null,
            completion_tokens: null,
          }),
          call({ attempt: 2, cost_usd: 0.0021 }),
        ],
      }),
    );
    const items = texts(stepMeta(live, "running"));
    expect(items).toEqual(["1 LLM call so far", "2 attempts", "1 failed attempt", "$0.0021"]);
    expect(items.filter((text) => text.includes("so far"))).toHaveLength(1);
    const toolsOnly = stepFacts(
      step({
        tool_calls: [
          {
            tool: "lookup_order",
            started_at: at(0),
            duration_ms: 5,
            status: "ok",
            error_type: null,
          },
        ],
      }),
    );
    expect(texts(stepMeta(toolsOnly, "running"))).toEqual(["1 tool call so far"]);
    expect(texts(stepMeta(live, "ok"))).not.toContain("1 LLM call so far");
  });

  it("labels calls without a step by the step", () => {
    expect(purposeGroupLabel("classify", "classify")).toBe("Classify step");
    expect(purposeGroupLabel("draft", "draft_reply")).toBe("Draft reply step");
    expect(purposeGroupLabel("judge", null)).toBe("Eval judge · outside the agent");
    expect(purposeGroupLabel("rerank", null)).toBe("rerank · outside the agent");
  });
});

describe("schema", () => {
  it("parses the API's own trace with a running step and an Abandoned run", () => {
    const raw = JSON.parse(
      readFileSync(new URL("../fixtures/ticket-trace-running.json", import.meta.url), "utf-8"),
    );
    const parsed = ticketTrace.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const live = parsed.data.runs[1] as TraceRun;
    expect(live.steps.map((s) => [s.step, s.status, s.duration_ms])).toEqual([
      ["classify", "ok", 10],
      ["draft_reply", "running", null],
    ]);
    expect(runSummary(live, "processing")).toMatch(
      /^1 step finished so far\. Draft reply is running\./,
    );
    expect(runStatusView(parsed.data.runs[0] as TraceRun, "processing")).toMatchObject({
      label: "Did not finish",
    });
  });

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
});

describe("AgentTrace", () => {
  const render = (value: TicketTrace, status: TicketStatus, renderedAt: number | null = null) =>
    renderToStaticMarkup(
      <AgentTrace trace={value} ticketStatus={status} toolCalls={[]} renderedAt={renderedAt} />,
    );
  const toggleState = (html: string) =>
    html.match(/<h2[^>]*><button[^>]*aria-expanded="(true|false)"/)?.[1];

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

  it("is collapsed by default and open on a failed ticket, with the failed step expanded", () => {
    expect(toggleState(render(failed, "approved"))).toBe("false");
    const open = render(failed, "failed");
    expect(toggleState(open)).toBe("true");
    expect(open).toContain('Failed: <span class="font-mono">TimeoutError</span>');
    expect(open).toContain("Failed at Draft reply: TimeoutError.");
    expect(open).toMatch(/data-testid="trace-step-detail"(?![^>]*hidden)/);
    expect(open).toContain("LLM attempts");
  });

  it("separates meta items with a no-break space, a hidden dot and a spoken comma", () => {
    const html = render(trace(), "approved");
    expect(html).toContain(
      '<span data-testid="meta-item">1 run<span data-testid="meta-separator" aria-hidden="true" class="font-sans text-fg-tertiary">\u00a0·</span><span class="sr-only">,</span></span> ',
    );
    expect(html).toContain('<span data-testid="meta-item">2.0 s agent time</span>');
    expect(html).toContain('data-testid="meta-items" class="min-w-0 wrap-anywhere"');
    const metaLines =
      html.match(/data-testid="meta-items"[\s\S]*?<\/span><\/span>(?!<span)/g) ?? [];
    expect(metaLines.length).toBeGreaterThan(0);
    for (const line of metaLines) expect(line).not.toContain("whitespace-nowrap");
  });

  it("keeps a warning icon with the first word of its item and lets the rest wrap", () => {
    const html = render(
      trace({
        runs: [
          run({
            steps: [step({ llm_calls: [call({ status: "timeout" }), call({ attempt: 2 })] })],
          }),
        ],
      }),
      "approved",
    );
    expect(html).toMatch(
      /<span data-testid="meta-item" class="text-attention-fg"><span class="whitespace-nowrap"><svg[^>]*>.*?<\/svg>1<\/span> failed attempt/,
    );
  });

  it("wraps the step meta and attempt lines anywhere when a token is wider than the line", () => {
    const html = render(
      trace({
        runs: [
          run({
            steps: [
              step({
                status: "error",
                error_type: "TimeoutError",
                llm_calls: [
                  call({
                    model_requested: "openrouter/openai/text-embedding-3-small",
                    model_used: "openai/gpt-4o-mini",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      "approved",
    );
    expect(html).toContain(
      '<p data-testid="attempt-detail" class="min-w-0 text-caption text-fg-tertiary wrap-anywhere">',
    );
    expect(html).toContain('<p class="min-w-0 text-caption text-fg-tertiary wrap-anywhere">');
    expect(html).toContain("asked for openrouter/openai/text-embedding-3-small");
  });

  it("shows No end with the word recorded only for screen readers", () => {
    const stuck = trace({ runs: [runningRun([step({ duration_ms: 100 }), runningStep(200)])] });
    const html = render(stuck, "awaiting_approval");
    expect(html).toContain(
      'No end<span class="sr-only">\u00a0recorded</span><span class="sr-only">, started +200 ms after the run began</span>',
    );
    expect(html).toContain("Did not finish");
    expect(html).toContain("No end recorded");
  });

  it("says the looked-up list is from an earlier run while the ticket is working", () => {
    const toolCalls = [{ tool: "lookup_order", input: { order_number: "1047" }, result: "found" }];
    const working = renderToStaticMarkup(
      <AgentTrace
        trace={trace({ runs: [runningRun([runningStep(0)])] })}
        ticketStatus="processing"
        toolCalls={toolCalls}
        renderedAt={Date.parse(T0) + 100}
      />,
    );
    expect(working).toMatch(
      /1 tool call<span[^>]*>\u00a0·<\/span><span class="sr-only">,<\/span><\/span> <span data-testid="meta-item">earlier run</,
    );
    expect(working).not.toContain("latest run");
    const done = renderToStaticMarkup(
      <AgentTrace trace={trace()} ticketStatus="approved" toolCalls={toolCalls} />,
    );
    expect(done).toContain(">latest run</span>");
    expect(lookedUpMeta(2, "received")).toEqual(["2 tool calls", "earlier run"]);
    expect(lookedUpMeta(2, "awaiting_approval")).toEqual(["2 tool calls", "latest run"]);
  });

  it("renders a running step as a hollow bar with the word Running", () => {
    const live = trace({
      runs: [runningRun([step({ duration_ms: 100 }), runningStep(200)])],
    });
    const html = render(live, "processing", Date.parse(T0) + 400);
    expect(html).toContain('data-state="running"');
    expect(html).toContain('data-kind="running"');
    expect(html).toContain("trace-bar-running");
    expect(html).toContain(
      'Running<span class="sr-only">, started +200 ms after the run began</span>',
    );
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
    expect(html).toContain("Classify step");
    expect(html).toContain("Eval judge · outside the agent");
    expect(html).toContain("unknown price");
    expect(html).toContain('Look up order (<span class="font-mono">lookup_order</span>)');
    expect(html).not.toContain('data-testid="trace-run"');
  });

  it("shows the empty state and None for LLM time", () => {
    const html = render(
      trace({ runs: [], totals: totals({ runs: 0, llm_calls: 0, wall_time_ms: null }) }),
      "failed",
    );
    expect(html).toContain("No runs yet");
    expect(html).toContain("The agent has not worked on this ticket yet.");
    const none = render(
      trace({ runs: [run()], totals: totals({ llm_calls: 0, llm_latency_ms: 0 }) }),
      "failed",
    );
    expect(none).toMatch(/LLM time<\/dt><dd[^>]*><span class="text-fg-tertiary">None<\/span>/);
  });

  it("captions attempts when they outnumber calls", () => {
    const html = render(
      trace({
        runs: [
          run({
            steps: [step({ llm_calls: [call({ status: "timeout" }), call({ attempt: 2 })] })],
          }),
        ],
      }),
      "failed",
    );
    expect(html).toMatch(/LLM calls<\/dt><dd[^>]*>1<span[^>]*>2 attempts, retries included/);
  });

  it("hides older runs behind a button when there are more than three", () => {
    const runs = [1, 2, 3, 4, 5].map((n) => run({ kind: n === 1 ? "process" : "reprocess" }));
    const html = render(trace({ runs }), "failed");
    expect(html).toContain("Show 2 earlier runs");
    expect(html).toContain("Run 5 · Reprocessing");
  });
});

describe("AgentTraceError", () => {
  it("renders the cause and a Try again button, without role=alert", () => {
    const html = renderToStaticMarkup(
      <AgentTraceError ticketId="7f1c0e8e-0000-4000-8000-000000000001" kind="timeout" />,
    );
    expect(html).toContain("The agent trace could not be loaded. The API took too long to answer.");
    expect(html).toContain(">Try again</button>");
    expect(html).toContain("<h2");
    expect(html).not.toContain('role="alert"');
  });

  it("names every cause", () => {
    expect(traceErrorText("unavailable")).toBe(
      "The agent trace could not be loaded. The database is unavailable.",
    );
    expect(traceErrorText("unreachable")).toBe(
      "The agent trace could not be loaded. The API can't be reached.",
    );
    expect(traceErrorText("invalid_response")).toBe("The agent trace could not be loaded.");
  });

  it("maps timeouts to the unreachable copy on other screens", () => {
    expect(loadErrorCopy("timeout")).toEqual(loadErrorCopy("unreachable"));
  });
});

describe("TraceErrorBoundary", () => {
  const ticketId = "7f1c0e8e-0000-4000-8000-000000000001";

  it("stays failed until a new read arrives, then resets on that render", () => {
    expect(TraceErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    expect(
      TraceErrorBoundary.getDerivedStateFromProps(
        { ticketId, resetKey: 1, children: null },
        { failed: true, resetKey: 1 },
      ),
    ).toBeNull();
    expect(
      TraceErrorBoundary.getDerivedStateFromProps(
        { ticketId, resetKey: 2, children: null },
        { failed: true, resetKey: 1 },
      ),
    ).toEqual({ failed: false, resetKey: 2 });
  });

  it("renders the trace when nothing throws", () => {
    const html = renderToStaticMarkup(
      <TraceErrorBoundary ticketId={ticketId} resetKey={1}>
        <AgentTrace trace={trace()} ticketStatus="approved" toolCalls={[]} renderedAt={1} />
      </TraceErrorBoundary>,
    );
    expect(html).toContain('data-testid="agent-trace"');
    expect(html).not.toContain("trace-error");
  });

  it("shows the render-error notice with a Try again button and no local reset", () => {
    const boundary = new TraceErrorBoundary({ ticketId, resetKey: 1, children: null });
    boundary.state = { failed: true, resetKey: 1 };
    const html = renderToStaticMarkup(<div>{boundary.render()}</div>);
    expect(html).toContain(`The agent trace could not be loaded. ${RENDER_ERROR_CAUSE}`);
    expect(html).toContain(">Try again</button>");
    expect(html).not.toContain('role="alert"');
    expect(Object.keys(boundary)).not.toContain("onRetry");
  });
});
