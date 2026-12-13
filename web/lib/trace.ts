import { formatNumber, formatTraceDuration, formatUsd, plural } from "./format";
import {
  knownLabel,
  LLM_PURPOSE_LABEL,
  type StateIconName,
  TICKET_STATUS,
  type Tone,
  TRACE_STEP_LABEL,
} from "./labels";
import type {
  TicketStatus,
  TicketTrace,
  TraceLLMCall,
  TraceRun,
  TraceStep,
  TraceTotals,
} from "./schemas";

export type BarGeometry = { start: number; width: number };

export function isWorking(status: TicketStatus): boolean {
  return status === "received" || status === "processing";
}

function msBetween(from: string, to: string): number {
  const value = Date.parse(to) - Date.parse(from);
  return Number.isFinite(value) ? value : 0;
}

export function stepOffsetMs(run: TraceRun, step: TraceStep): number {
  return Math.max(0, msBetween(run.started_at, step.started_at));
}

export function runScale(run: TraceRun): number {
  if (run.duration_ms !== null && run.duration_ms > 0) return run.duration_ms;
  const ends = run.steps.map((step) => stepOffsetMs(run, step) + Math.max(0, step.duration_ms));
  const largest = Math.max(0, ...ends);
  return largest > 0 ? largest : 1;
}

export function barGeometry(run: TraceRun, step: TraceStep): BarGeometry {
  const scale = runScale(run);
  const start = Math.min(stepOffsetMs(run, step) / scale, 0.99);
  const width = Math.min(Math.max(0, step.duration_ms) / scale, 1 - start);
  return { start, width };
}

export function stepLabel(name: string) {
  return knownLabel(TRACE_STEP_LABEL, name);
}

export function purposeLabel(purpose: string) {
  return knownLabel(LLM_PURPOSE_LABEL, purpose);
}

export function knownCost(calls: TraceLLMCall[]): number {
  return calls.reduce((sum, call) => sum + (call.cost_usd ?? 0), 0);
}

export function allTraceCalls(trace: TicketTrace): TraceLLMCall[] {
  const inRuns = trace.runs.flatMap((run) => run.steps.flatMap((step) => step.llm_calls));
  const untraced = trace.untraced_llm_calls.flatMap((group) => group.llm_calls);
  return [...inRuns, ...untraced];
}

export function distinctModels(calls: TraceLLMCall[]): string[] {
  const models = calls.map((call) => call.model_used).filter((model) => model !== null);
  return [...new Set(models)];
}

export type CostText = { text: string; caption: string | null; unknown: boolean };

export function totalCost(totals: TraceTotals, calls: TraceLLMCall[]): CostText {
  if (totals.cost_usd !== null)
    return { text: formatUsd(totals.cost_usd), caption: null, unknown: false };
  const caption =
    totals.calls_without_cost > 0
      ? `${plural(totals.calls_without_cost, "call")} had no known price`
      : null;
  if (!calls.some((call) => call.cost_usd !== null))
    return { text: "Unknown", caption, unknown: true };
  const sum = totals.known_cost_usd ?? knownCost(calls);
  return { text: `at least ${formatUsd(sum)}`, caption, unknown: false };
}

function metaCost(cost: CostText): string {
  return cost.unknown ? "cost unknown" : cost.text;
}

export function traceMeta(trace: TicketTrace, ticketStatus: TicketStatus): string {
  const { totals } = trace;
  const calls = plural(totals.llm_calls, "LLM call");
  if (trace.runs.length === 0 && totals.llm_calls === 0) return "No runs yet";
  if (isWorking(ticketStatus) && trace.runs.some((run) => run.status === "running"))
    return `Running · ${calls} so far`;
  const cost = metaCost(totalCost(totals, allTraceCalls(trace)));
  if (!trace.timings_available) return `${calls} · ${cost} · no timeline`;
  const parts = [plural(totals.runs, "run"), calls, cost];
  if (totals.wall_time_ms !== null)
    parts.push(`${formatTraceDuration(totals.wall_time_ms)} agent time`);
  if (totals.llm_errors > 0) parts.push(plural(totals.llm_errors, "failed attempt"));
  return parts.join(" · ");
}

function firstMax<T>(items: T[], value: (item: T) => number): T | null {
  let best: T | null = null;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const current = value(item);
    if (current > bestValue) {
      best = item;
      bestValue = current;
    }
  }
  return best;
}

export function runSummary(run: TraceRun): string {
  const { steps } = run;
  if (steps.length === 0)
    return run.duration_ms === null ? "No steps recorded yet." : "No steps were recorded.";
  const count = plural(steps.length, "step");
  const parts = [
    run.duration_ms === null
      ? `${count} so far.`
      : `${count} in ${formatTraceDuration(run.duration_ms)}.`,
  ];
  const slowest = firstMax(steps, (step) => step.duration_ms);
  if (slowest)
    parts.push(
      `Slowest step: ${stepLabel(slowest.step).text}, ${formatTraceDuration(slowest.duration_ms)}.`,
    );
  const costliest = firstMax(steps, (step) => knownCost(step.llm_calls));
  if (costliest && knownCost(costliest.llm_calls) > 0)
    parts.push(
      `Highest cost: ${stepLabel(costliest.step).text}, ${formatUsd(knownCost(costliest.llm_calls))}.`,
    );
  const failed = steps.find((step) => step.status === "error");
  if (failed)
    parts.push(
      `Failed at ${stepLabel(failed.step).text}: ${failed.error_type ?? "unknown error"}.`,
    );
  const paused = steps.find((step) => step.status === "interrupted");
  if (paused) parts.push(`Paused at ${stepLabel(paused.step).text} for a person's decision.`);
  return parts.join(" ");
}

export type StepFacts = {
  logicalCalls: number;
  attempts: number;
  retried: boolean;
  failedAttempts: number;
  fallback: boolean;
  cost: number;
  tools: number;
};

export function stepFacts(step: TraceStep): StepFacts {
  const calls = step.llm_calls;
  const firsts = calls.filter((call) => call.attempt <= 1).length;
  return {
    logicalCalls: calls.length > 0 ? Math.max(1, firsts) : 0,
    attempts: calls.length,
    retried: calls.some((call) => call.attempt > 1),
    failedAttempts: calls.filter((call) => call.status !== "ok").length,
    fallback: calls.some((call) => call.fallback_used),
    cost: knownCost(calls),
    tools: step.tool_calls.length,
  };
}

export function stepMeta(facts: StepFacts): string[] {
  const parts: string[] = [];
  if (facts.logicalCalls > 0) parts.push(plural(facts.logicalCalls, "LLM call"));
  if (facts.tools > 0) parts.push(plural(facts.tools, "tool call"));
  if (facts.cost > 0) parts.push(formatUsd(facts.cost));
  if (facts.retried) parts.push(plural(facts.attempts, "attempt"));
  return parts;
}

export type RunStatusView =
  | { kind: "badge"; tone: Tone; icon: StateIconName; label: string }
  | { kind: "raw"; value: string };

const DECIDED_RUN_STATUSES = new Set([
  "awaiting_approval",
  "auto_approved",
  "approved",
  "rejected",
  "failed",
]);

export function runStatusView(run: TraceRun, ticketStatus: TicketStatus): RunStatusView {
  if (DECIDED_RUN_STATUSES.has(run.status)) {
    const meta = TICKET_STATUS[run.status as TicketStatus];
    return { kind: "badge", tone: meta.tone, icon: meta.icon, label: meta.label };
  }
  if (run.status === "running")
    return isWorking(ticketStatus)
      ? { kind: "badge", tone: "info", icon: "CircleNotch", label: "Running" }
      : { kind: "badge", tone: "attention", icon: "Warning", label: "Did not finish" };
  if (run.status === "cancelled")
    return {
      kind: "badge",
      tone: "attention",
      icon: "Warning",
      label: "Stopped before it finished",
    };
  return { kind: "raw", value: run.status };
}

export function runDuration(run: TraceRun, ticketStatus: TicketStatus): string | null {
  if (run.duration_ms !== null) return formatTraceDuration(run.duration_ms);
  if (run.status === "running" && !isWorking(ticketStatus)) return "No end recorded";
  return null;
}

export function callTokens(call: TraceLLMCall): string {
  if (call.prompt_tokens === null && call.completion_tokens === null) return "no token count";
  const prompt = call.prompt_tokens === null ? "no" : formatNumber(call.prompt_tokens);
  const completion = call.completion_tokens === null ? "no" : formatNumber(call.completion_tokens);
  const text = `${prompt} prompt + ${completion} completion tokens`;
  return call.tokens_estimated ? `${text} (estimated)` : text;
}

export function callDetail(call: TraceLLMCall): {
  before: string;
  cost: string | null;
  after: string;
} {
  const before = `${formatTraceDuration(call.latency_ms)} · ${callTokens(call)} · `;
  const cost = call.cost_usd === null ? null : formatUsd(call.cost_usd);
  const extras: string[] = [];
  if (call.model_used !== call.model_requested) extras.push(`asked for ${call.model_requested}`);
  if (call.provider) extras.push(`via ${call.provider}`);
  return { before, cost, after: extras.map((extra) => ` · ${extra}`).join("") };
}

export function purposeGroupLabel(purpose: string, step: string | null): string {
  const head = purposeLabel(purpose).text;
  return step === null ? `${head} · outside the agent` : `${head} · ${stepLabel(step).text}`;
}

export function hasTraceContent(trace: TicketTrace): boolean {
  return (
    trace.runs.length > 0 ||
    trace.totals.llm_calls > 0 ||
    trace.untraced_llm_calls.length > 0 ||
    trace.untraced_tool_calls.length > 0
  );
}
