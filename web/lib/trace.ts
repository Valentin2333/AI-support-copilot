import {
  formatNumber,
  formatTraceDuration,
  formatUsd,
  formatUsdLowerBound,
  plural,
} from "./format";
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

export const ABANDONED = "Abandoned";

export type BarGeometry = { start: number; width: number };

export type StepState = "ok" | "error" | "interrupted" | "running" | "unfinished" | "other";

export type BarKind = "ok" | "error" | "paused" | "running";

export function isWorking(status: TicketStatus): boolean {
  return status === "received" || status === "processing";
}

export function isLiveRun(run: TraceRun, ticketStatus: TicketStatus): boolean {
  return run.status === "running" && isWorking(ticketStatus);
}

export function runDidNotFinish(run: TraceRun, ticketStatus: TicketStatus): boolean {
  if (run.status === "running") return !isWorking(ticketStatus);
  return run.status === "failed" && run.error_type === ABANDONED;
}

export function stepState(run: TraceRun, step: TraceStep, ticketStatus: TicketStatus): StepState {
  if (step.status === "running") return isLiveRun(run, ticketStatus) ? "running" : "unfinished";
  if (step.status === "error") return step.error_type === ABANDONED ? "unfinished" : "error";
  if (step.status === "ok" || step.status === "interrupted") return step.status;
  return "other";
}

export function barKind(state: StepState): BarKind {
  if (state === "running") return "running";
  if (state === "error") return "error";
  if (state === "interrupted" || state === "unfinished") return "paused";
  return "ok";
}

function isFinished(state: StepState): boolean {
  return state !== "running" && state !== "unfinished";
}

function msBetween(from: string, to: string): number {
  const value = Date.parse(to) - Date.parse(from);
  return Number.isFinite(value) ? value : 0;
}

export function stepOffsetMs(run: TraceRun, step: TraceStep): number {
  return Math.max(0, msBetween(run.started_at, step.started_at));
}

function recordedEnds(run: TraceRun, ticketStatus: TicketStatus): number[] {
  return run.steps
    .filter((step) => step.duration_ms !== null && isFinished(stepState(run, step, ticketStatus)))
    .map((step) => stepOffsetMs(run, step) + Math.max(0, step.duration_ms ?? 0));
}

export function runScale(
  run: TraceRun,
  ticketStatus: TicketStatus,
  renderedAt: number | null = null,
): number {
  const ends = recordedEnds(run, ticketStatus);
  if (isLiveRun(run, ticketStatus)) {
    const elapsed = renderedAt === null ? 0 : renderedAt - Date.parse(run.started_at);
    const running = run.steps
      .filter((step) => step.status === "running")
      .map((step) => stepOffsetMs(run, step) + 1);
    const largest = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0, ...ends, ...running);
    return largest > 0 ? largest : 1;
  }
  if (run.duration_ms !== null && run.duration_ms > 0) return run.duration_ms;
  const largest = Math.max(0, ...ends);
  return largest > 0 ? largest : 1;
}

export function barGeometry(
  run: TraceRun,
  step: TraceStep,
  ticketStatus: TicketStatus,
  renderedAt: number | null = null,
): BarGeometry {
  const scale = runScale(run, ticketStatus, renderedAt);
  const start = Math.min(stepOffsetMs(run, step) / scale, 0.99);
  const state = stepState(run, step, ticketStatus);
  if (state === "running") return { start, width: 1 - start };
  if (state === "unfinished") return { start, width: 0 };
  const width = Math.min(Math.max(0, step.duration_ms ?? 0) / scale, 1 - start);
  return { start, width };
}

export function stepLabel(name: string) {
  return knownLabel(TRACE_STEP_LABEL, name);
}

export function purposeLabel(purpose: string) {
  return knownLabel(LLM_PURPOSE_LABEL, purpose);
}

export function hasUnknownPrice(call: TraceLLMCall): boolean {
  if (call.cost_usd !== null) return false;
  return call.prompt_tokens !== null || call.completion_tokens !== null || call.status === "ok";
}

export function attemptCost(call: TraceLLMCall): string {
  if (call.cost_usd !== null) return formatUsd(call.cost_usd);
  return hasUnknownPrice(call) ? "unknown price" : "no charge recorded";
}

export function knownCost(calls: TraceLLMCall[]): number {
  return calls.reduce((sum, call) => sum + (call.cost_usd ?? 0), 0);
}

export function countCalls(calls: TraceLLMCall[]): number {
  return calls.filter((call) => call.attempt <= 1).length;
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
  const known = totals.known_cost_usd ?? knownCost(calls);
  if (known <= 0) return { text: "Unknown", caption, unknown: true };
  return { text: formatUsdLowerBound(known), caption, unknown: false };
}

export function callsSummary(trace: TicketTrace): { calls: number; attempts: number } {
  return { calls: countCalls(allTraceCalls(trace)), attempts: trace.totals.llm_calls };
}

export function hasTraceContent(trace: TicketTrace): boolean {
  return (
    trace.runs.length > 0 ||
    trace.totals.llm_calls > 0 ||
    trace.untraced_llm_calls.length > 0 ||
    trace.untraced_tool_calls.length > 0
  );
}

export function traceMeta(trace: TicketTrace, ticketStatus: TicketStatus): string[] {
  const { totals } = trace;
  if (!hasTraceContent(trace)) return ["No runs yet"];
  const { calls } = callsSummary(trace);
  const callText = plural(calls, "LLM call");
  if (trace.runs.some((run) => isLiveRun(run, ticketStatus)))
    return ["Running", `${callText} so far`];
  const cost = totalCost(totals, allTraceCalls(trace));
  const costText = cost.unknown ? "cost unknown" : cost.text;
  if (!trace.timings_available) {
    if (totals.llm_calls === 0 && trace.untraced_tool_calls.length > 0)
      return [plural(trace.untraced_tool_calls.length, "lookup"), "no timeline"];
    return [callText, costText, "no timeline"];
  }
  const parts = [plural(totals.runs, "run"), callText, costText];
  if (totals.wall_time_ms !== null)
    parts.push(`${formatTraceDuration(totals.wall_time_ms)} agent time`);
  if (totals.llm_errors > 0) parts.push(plural(totals.llm_errors, "failed attempt"));
  return parts;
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

function stepHasUnknownPrice(step: TraceStep): boolean {
  return step.llm_calls.some(hasUnknownPrice);
}

function costSentences(steps: TraceStep[]): string[] {
  const costliest = firstMax(steps, (step) => knownCost(step.llm_calls));
  const highest = costliest && knownCost(costliest.llm_calls) > 0 ? costliest : null;
  const unknown = steps.filter(stepHasUnknownPrice);
  const sentences: string[] = [];
  if (highest) {
    const amount = knownCost(highest.llm_calls);
    const label = stepLabel(highest.step).text;
    if (unknown.length === 0) sentences.push(`Highest cost: ${label}, ${formatUsd(amount)}.`);
    else {
      const text = stepHasUnknownPrice(highest) ? formatUsdLowerBound(amount) : formatUsd(amount);
      sentences.push(`Highest known cost: ${label}, ${text}.`);
    }
  }
  if (unknown.length > 0)
    sentences.push(
      `Price unknown for: ${unknown.map((step) => stepLabel(step.step).text).join(", ")}.`,
    );
  return sentences;
}

function headSentence(
  run: TraceRun,
  ticketStatus: TicketStatus,
  finished: TraceStep[],
  running: TraceStep | undefined,
): string {
  const total = run.steps.length;
  if (isLiveRun(run, ticketStatus)) {
    if (total === 0) return "No steps recorded yet.";
    const head = `${plural(finished.length, "step")} finished so far.`;
    return running ? `${head} ${stepLabel(running.step).text} is running.` : head;
  }
  if (runDidNotFinish(run, ticketStatus)) {
    if (total === 0) return "No steps were recorded before it stopped.";
    return `${plural(total, "step")} recorded before it stopped.`;
  }
  if (total === 0) return "No steps were recorded.";
  if (run.duration_ms === null) return `${plural(total, "step")}.`;
  return `${plural(total, "step")} in ${formatTraceDuration(run.duration_ms)}.`;
}

export function runSummary(run: TraceRun, ticketStatus: TicketStatus): string {
  const states = run.steps.map((step) => ({ step, state: stepState(run, step, ticketStatus) }));
  const finished = states.filter(({ state }) => isFinished(state)).map(({ step }) => step);
  const running = states.find(({ state }) => state === "running")?.step;
  const parts = [headSentence(run, ticketStatus, finished, running)];
  const slowest = firstMax(finished, (step) => step.duration_ms ?? 0);
  if (slowest)
    parts.push(
      `Slowest step: ${stepLabel(slowest.step).text}, ${formatTraceDuration(slowest.duration_ms ?? 0)}.`,
    );
  const priced = states.filter(({ state }) => state !== "running").map(({ step }) => step);
  parts.push(...costSentences(priced));
  const failed = states.find(({ state }) => state === "error")?.step;
  if (failed)
    parts.push(
      `Failed at ${stepLabel(failed.step).text}: ${failed.error_type ?? "unknown error"}.`,
    );
  const paused = states.find(({ state }) => state === "interrupted")?.step;
  if (paused) parts.push(`Paused at ${stepLabel(paused.step).text} for a person's decision.`);
  return parts.join(" ");
}

export type StepFacts = {
  calls: number;
  attempts: number;
  failedAttempts: number;
  fallback: boolean;
  tools: number;
  failedTools: number;
  knownCost: number;
  unknownPrice: boolean;
};

export function stepFacts(step: TraceStep): StepFacts {
  const llm = step.llm_calls;
  return {
    calls: countCalls(llm),
    attempts: llm.length,
    failedAttempts: llm.filter((call) => call.status !== "ok").length,
    fallback: llm.some((call) => call.fallback_used),
    tools: step.tool_calls.length,
    failedTools: step.tool_calls.filter((tool) => tool.status === "error").length,
    knownCost: knownCost(llm),
    unknownPrice: stepHasUnknownPrice(step),
  };
}

export function stepCost(facts: StepFacts): string | null {
  if (facts.unknownPrice)
    return facts.knownCost > 0 ? formatUsdLowerBound(facts.knownCost) : "cost unknown";
  return facts.knownCost > 0 ? formatUsd(facts.knownCost) : null;
}

export type MetaItem = { text: string; warning?: boolean };

export function stepMeta(facts: StepFacts, state: StepState): MetaItem[] {
  const showFailures = state !== "error";
  const entries: { item: MetaItem; count: boolean }[] = [];
  const add = (item: MetaItem, count: boolean) => entries.push({ item, count });
  if (facts.calls > 0) add({ text: plural(facts.calls, "LLM call") }, true);
  if (facts.attempts > facts.calls) add({ text: plural(facts.attempts, "attempt") }, true);
  if (showFailures && facts.failedAttempts > 0)
    add({ text: plural(facts.failedAttempts, "failed attempt"), warning: true }, true);
  if (facts.fallback) add({ text: "fallback model" }, false);
  if (facts.tools > 0) add({ text: plural(facts.tools, "tool call") }, true);
  if (showFailures && facts.failedTools > 0)
    add({ text: plural(facts.failedTools, "failed tool call"), warning: true }, true);
  const cost = stepCost(facts);
  if (cost) add({ text: cost }, false);
  const provisional = state === "running" ? entries.findIndex((entry) => entry.count) : -1;
  return entries.map(({ item }, index) =>
    index === provisional ? { ...item, text: `${item.text} so far` } : item,
  );
}

export function lookedUpMeta(count: number, ticketStatus: TicketStatus): string[] {
  return [plural(count, "tool call"), isWorking(ticketStatus) ? "earlier run" : "latest run"];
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

const DID_NOT_FINISH: RunStatusView = {
  kind: "badge",
  tone: "attention",
  icon: "Warning",
  label: "Did not finish",
};

export function runStatusView(run: TraceRun, ticketStatus: TicketStatus): RunStatusView {
  if (runDidNotFinish(run, ticketStatus)) return DID_NOT_FINISH;
  if (DECIDED_RUN_STATUSES.has(run.status)) {
    const meta = TICKET_STATUS[run.status as TicketStatus];
    return { kind: "badge", tone: meta.tone, icon: meta.icon, label: meta.label };
  }
  if (run.status === "running")
    return { kind: "badge", tone: "info", icon: "CircleNotch", label: "Running" };
  if (run.status === "cancelled")
    return {
      kind: "badge",
      tone: "attention",
      icon: "Warning",
      label: "Stopped before it finished",
    };
  return { kind: "raw", value: run.status };
}

export function runErrorText(run: TraceRun, ticketStatus: TicketStatus): string | null {
  if (run.status !== "failed" || runDidNotFinish(run, ticketStatus)) return null;
  return run.error_type;
}

export function runDuration(run: TraceRun, ticketStatus: TicketStatus): string | null {
  if (runDidNotFinish(run, ticketStatus)) return "No end recorded";
  if (run.duration_ms !== null) return formatTraceDuration(run.duration_ms);
  return null;
}

export function callTokens(call: TraceLLMCall): string {
  if (call.prompt_tokens === null && call.completion_tokens === null) return "no token count";
  const prompt = call.prompt_tokens === null ? "no" : formatNumber(call.prompt_tokens);
  const completion = call.completion_tokens === null ? "no" : formatNumber(call.completion_tokens);
  const text = `${prompt} prompt + ${completion} completion tokens`;
  return call.tokens_estimated ? `${text} (estimated)` : text;
}

export function callDetailItems(call: TraceLLMCall): string[] {
  const items = [formatTraceDuration(call.latency_ms), callTokens(call), attemptCost(call)];
  if (call.model_used !== call.model_requested) items.push(`asked for ${call.model_requested}`);
  if (call.provider) items.push(`via ${call.provider}`);
  return items;
}

export function purposeGroupLabel(purpose: string, step: string | null): string {
  if (step !== null) return `${stepLabel(step).text} step`;
  return `${purposeLabel(purpose).text} · outside the agent`;
}
