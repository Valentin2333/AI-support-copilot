"use client";

import { CaretRight } from "@phosphor-icons/react/ssr";
import { useRouter } from "next/navigation";
import {
  Component,
  type ErrorInfo,
  Fragment,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { Badge, Tag } from "@/components/ui/badge";
import { linkClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Disclosure } from "@/components/ui/disclosure";
import { LocalTime } from "@/components/ui/local-time";
import { Notice } from "@/components/ui/notice";
import { SkeletonBlock, SkeletonRegion } from "@/components/ui/skeleton";
import { StateIcon } from "@/components/ui/state-icon";
import type { LoadErrorKind } from "@/lib/error-copy";
import { formatNumber, formatTraceDuration, plural } from "@/lib/format";
import { knownLabel, RUN_KIND_LABEL } from "@/lib/labels";
import type {
  TicketStatus,
  TicketTrace,
  ToolCall,
  TraceLLMCall,
  TraceRun,
  TraceStep,
  TraceToolCall,
} from "@/lib/schemas";
import {
  allTraceCalls,
  type BarKind,
  barGeometry,
  barKind,
  callDetailItems,
  callsSummary,
  distinctModels,
  hasTraceContent,
  lookedUpMeta,
  type MetaItem,
  purposeGroupLabel,
  purposeLabel,
  runDuration,
  runErrorText,
  runStatusView,
  runSummary,
  type StepState,
  stepFacts,
  stepLabel,
  stepMeta,
  stepOffsetMs,
  stepState,
  totalCost,
  traceMeta,
} from "@/lib/trace";

const VISIBLE_RUNS = 3;
const TITLE = "Agent trace";

const focusRequest: { ticketId: string | null } = { ticketId: null };

function requestTraceFocus(ticketId: string) {
  focusRequest.ticketId = ticketId;
}

function takeTraceFocus(ticketId: string): boolean {
  if (focusRequest.ticketId !== ticketId) return false;
  focusRequest.ticketId = null;
  return true;
}

type TraceContext = { ticketStatus: TicketStatus; renderedAt: number | null };

export function AgentTrace({
  trace,
  ticketStatus,
  toolCalls,
  renderedAt = null,
}: {
  trace: TicketTrace;
  ticketStatus: TicketStatus;
  toolCalls: ToolCall[];
  renderedAt?: number | null;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!takeTraceFocus(trace.ticket_id)) return;
    sectionRef.current?.querySelector<HTMLButtonElement>("h2 button")?.focus();
  }, [trace.ticket_id]);
  return (
    <section
      ref={sectionRef}
      aria-label={TITLE}
      data-testid="agent-trace"
      className="@container min-w-0"
    >
      <Disclosure
        summary={TITLE}
        headingLevel={2}
        meta={<MetaItems items={traceMeta(trace, ticketStatus).map((text) => ({ text }))} />}
        defaultOpen={ticketStatus === "failed"}
      >
        <TraceBody trace={trace} context={{ ticketStatus, renderedAt }} toolCalls={toolCalls} />
      </Disclosure>
    </section>
  );
}

function MetaItems({ items }: { items: MetaItem[] }) {
  return (
    <span data-testid="meta-items" className="min-w-0 wrap-anywhere">
      {items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list built in this order on every render
        <Fragment key={index}>
          {index > 0 ? " " : null}
          <span data-testid="meta-item" className={item.warning ? "text-attention-fg" : undefined}>
            {item.warning ? <WarningText text={item.text} /> : item.text}
            {index < items.length - 1 ? (
              <>
                <span data-testid="meta-separator" aria-hidden="true" className="text-fg-tertiary">
                  {"\u00a0·"}
                </span>
                <span className="sr-only">,</span>
              </>
            ) : null}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function WarningText({ text }: { text: string }) {
  const space = text.indexOf(" ");
  const head = space === -1 ? text : text.slice(0, space);
  const tail = space === -1 ? "" : text.slice(space);
  return (
    <>
      <span className="whitespace-nowrap">
        <StateIcon
          name="Warning"
          size={16}
          className="mr-1 inline-block align-text-bottom text-attention-icon"
        />
        {head}
      </span>
      {tail}
    </>
  );
}

function TraceBody({
  trace,
  context,
  toolCalls,
}: {
  trace: TicketTrace;
  context: TraceContext;
  toolCalls: ToolCall[];
}) {
  const lookedUp = <LookedUp calls={toolCalls} ticketStatus={context.ticketStatus} />;
  if (!hasTraceContent(trace)) {
    return (
      <div className="space-y-4">
        <p className="text-body text-fg-tertiary">The agent has not worked on this ticket yet.</p>
        {lookedUp}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <p className="text-small text-fg-secondary">
          {trace.timings_available
            ? "Each run of the agent on this ticket, step by step. Bars show when a step started and how long it took, scaled to its own run."
            : "This ticket was processed before the agent recorded its steps, so there is no timeline. Its LLM calls and lookups are listed below."}
        </p>
        <Totals trace={trace} />
      </div>
      {trace.timings_available ? <Runs runs={trace.runs} context={context} /> : null}
      <Untraced trace={trace} />
      {lookedUp}
    </div>
  );
}

function Totals({ trace }: { trace: TicketTrace }) {
  const { totals } = trace;
  const calls = allTraceCalls(trace);
  const cost = totalCost(totals, calls);
  const models = distinctModels(calls);
  const counts = callsSummary(trace);
  return (
    <div className="space-y-3">
      <dl
        data-testid="trace-totals"
        className="grid grid-cols-2 gap-x-4 gap-y-3 @trace:grid-cols-4"
      >
        <Total label="Runs">{formatNumber(totals.runs)}</Total>
        <Total label="Agent time" caption="Working time, not time waiting for a person">
          {totals.wall_time_ms === null ? (
            <span className="text-fg-tertiary">No data</span>
          ) : (
            formatTraceDuration(totals.wall_time_ms)
          )}
        </Total>
        <Total
          label="LLM calls"
          caption={
            counts.attempts > counts.calls
              ? `${plural(counts.attempts, "attempt")}, retries included`
              : null
          }
        >
          {formatNumber(counts.calls)}
        </Total>
        <Total label="LLM time">
          {totals.llm_calls === 0 ? (
            <span className="text-fg-tertiary">None</span>
          ) : (
            formatTraceDuration(totals.llm_latency_ms)
          )}
        </Total>
        <Total
          label="Tokens"
          caption={`${formatNumber(totals.prompt_tokens)} prompt, ${formatNumber(totals.completion_tokens)} completion`}
        >
          <span className="inline-flex flex-wrap items-center gap-2">
            {formatNumber(totals.total_tokens)}
            {totals.tokens_estimated ? <Tag>Estimated</Tag> : null}
          </span>
        </Total>
        <Total label="Cost (USD)" caption={cost.caption}>
          <span className={cost.unknown ? "text-fg-tertiary" : undefined}>{cost.text}</span>
        </Total>
        <Total label="Failed attempts">{formatNumber(totals.llm_errors)}</Total>
      </dl>
      {models.length > 0 || calls.some((call) => call.is_mock || call.fallback_used) ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {models.map((model) => (
            <span
              key={model}
              className="min-w-0 font-mono text-caption text-fg-secondary wrap-anywhere"
            >
              {model}
            </span>
          ))}
          {calls.some((call) => call.is_mock) ? <Tag>Mock model</Tag> : null}
          {calls.some((call) => call.fallback_used) ? <Tag>Fallback model used</Tag> : null}
        </div>
      ) : null}
    </div>
  );
}

function Total({
  label,
  caption,
  children,
}: {
  label: string;
  caption?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-small text-fg-secondary">{label}</dt>
      <dd className="tabular text-body text-fg">
        {children}
        {caption ? <span className="block text-caption text-fg-tertiary">{caption}</span> : null}
      </dd>
    </div>
  );
}

function Runs({ runs, context }: { runs: TraceRun[]; context: TraceContext }) {
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const hidden = Math.max(0, runs.length - VISIBLE_RUNS);
  const numbered = runs.map((run, index) => ({ run, number: index + 1 }));
  const earlier = numbered.slice(0, hidden);
  const latest = numbered.slice(hidden);
  return (
    <div className="space-y-6">
      {hidden > 0 ? (
        <div className="space-y-6">
          <button
            type="button"
            aria-expanded={showAll}
            aria-controls={listId}
            onClick={() => setShowAll((value) => !value)}
            className={cn(linkClasses, "min-h-6 text-small pointer-coarse:min-h-touch")}
          >
            {showAll
              ? `Hide ${plural(hidden, "earlier run")}`
              : `Show ${plural(hidden, "earlier run")}`}
          </button>
          <div id={listId} hidden={!showAll} className="space-y-6">
            {earlier.map(({ run, number }) => (
              <RunSection key={run.id} run={run} number={number} context={context} />
            ))}
          </div>
        </div>
      ) : null}
      {latest.map(({ run, number }) => (
        <RunSection key={run.id} run={run} number={number} context={context} />
      ))}
    </div>
  );
}

function RunSection({
  run,
  number,
  context,
}: {
  run: TraceRun;
  number: number;
  context: TraceContext;
}) {
  const headingId = useId();
  const summaryId = useId();
  const kind = knownLabel(RUN_KIND_LABEL, run.kind);
  const duration = runDuration(run, context.ticketStatus);
  const errorText = runErrorText(run, context.ticketStatus);
  return (
    <section aria-labelledby={headingId} data-testid="trace-run" className="space-y-2">
      <h3 id={headingId} className="font-semibold text-body text-fg">
        Run {number} · {kind.known ? kind.text : <span className="font-mono">{kind.text}</span>}
      </h3>
      <p data-testid="run-line" className="text-small text-fg-secondary">
        <span className="whitespace-nowrap">
          <RunStatus run={run} ticketStatus={context.ticketStatus} />
          <Separator />
        </span>{" "}
        {errorText ? (
          <>
            <span className="font-mono wrap-anywhere">
              {errorText}
              <Separator />
            </span>{" "}
          </>
        ) : null}
        {duration ? (
          <>
            <span className="whitespace-nowrap tabular">
              {duration}
              <Separator />
            </span>{" "}
          </>
        ) : null}
        <span className="whitespace-nowrap">
          started <LocalTime iso={run.started_at} seconds />
        </span>
      </p>
      <p id={summaryId} data-testid="run-summary" className="text-small text-fg-secondary">
        {runSummary(run, context.ticketStatus)}
      </p>
      {run.steps.length > 0 ? (
        <ol
          aria-label={`Steps of run ${number}`}
          aria-describedby={summaryId}
          className="space-y-1"
        >
          {run.steps.map((step, index) => (
            <StepRow
              // biome-ignore lint/suspicious/noArrayIndexKey: steps have no id; a step name can repeat within a run
              key={`${step.step}-${index}`}
              run={run}
              step={step}
              context={context}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function Separator() {
  return (
    <>
      <span aria-hidden="true" className="text-fg-tertiary">
        {"\u00a0·"}
      </span>
      <span className="sr-only">,</span>
    </>
  );
}

function RunStatus({ run, ticketStatus }: { run: TraceRun; ticketStatus: TicketStatus }) {
  const view = runStatusView(run, ticketStatus);
  if (view.kind === "raw") return <Tag className="font-mono">{view.value}</Tag>;
  return (
    <Badge tone={view.tone} icon={view.icon}>
      {view.label}
    </Badge>
  );
}

const BAR_CLASSES: Record<BarKind, string> = {
  ok: "bg-trace-bar",
  error: "bg-trace-bar-error",
  paused: "bg-trace-bar-paused",
  running: "trace-bar-running",
};

function StepRow({
  run,
  step,
  context,
}: {
  run: TraceRun;
  step: TraceStep;
  context: TraceContext;
}) {
  const [open, setOpen] = useState(step.status === "error");
  const panelId = useId();
  const label = stepLabel(step.step);
  const state = stepState(run, step, context.ticketStatus);
  const meta = stepMeta(stepFacts(step), state);
  const expandable = step.llm_calls.length > 0 || step.tool_calls.length > 0;
  const geometry = barGeometry(run, step, context.ticketStatus, context.renderedAt);
  const offset = formatTraceDuration(stepOffsetMs(run, step), true);
  const name = <span className={cn("font-medium", !label.known && "font-mono")}>{label.text}</span>;

  return (
    <li
      data-testid="trace-step"
      data-status={step.status}
      data-state={state}
      className="grid min-h-row grid-cols-trace-narrow gap-x-3 @trace:grid-cols-trace"
    >
      <div className="col-start-1 row-start-1 min-w-0">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className="color-motion -mx-1 inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-sm px-1 text-left text-body text-fg hover:bg-surface-hover pointer-coarse:min-h-touch"
          >
            <CaretRight
              size={16}
              aria-hidden="true"
              className={cn("caret-motion shrink-0 text-icon", open && "rotate-90")}
            />
            {name}
          </button>
        ) : (
          <span className="inline-flex min-h-6 max-w-full items-center gap-1.5 text-body text-fg">
            <span aria-hidden="true" className="size-4 shrink-0" />
            {name}
          </span>
        )}
      </div>

      <div className="col-start-2 row-start-1 flex min-h-6 items-center justify-end @trace:col-start-3">
        <StepDuration step={step} state={state} offset={offset} />
      </div>

      <div className="col-span-2 row-start-2 py-1 @trace:col-span-1 @trace:col-start-2 @trace:row-start-1 @trace:py-2">
        <div
          aria-hidden="true"
          data-testid="trace-track"
          className="trace-track relative h-2 rounded-xs border border-transparent bg-trace-track"
        >
          <span
            data-testid="trace-bar"
            data-kind={barKind(state)}
            className={cn(
              "trace-bar absolute -inset-y-px min-w-0.5 rounded-xs",
              BAR_CLASSES[barKind(state)],
            )}
            style={{
              insetInlineStart: `${geometry.start * 100}%`,
              width: `${geometry.width * 100}%`,
            }}
          />
        </div>
      </div>

      <div className="col-span-2 row-start-3 min-w-0 space-y-0.5 pl-5.5 @trace:col-span-2 @trace:col-start-1 @trace:row-start-2">
        {meta.length > 0 ? (
          <p className="min-w-0 text-caption text-fg-tertiary wrap-anywhere">
            <MetaItems items={meta} />
          </p>
        ) : null}
        <StepStatus step={step} state={state} />
      </div>

      {expandable ? (
        <div
          id={panelId}
          hidden={!open}
          data-testid="trace-step-detail"
          className="col-span-full ml-6 space-y-3 border-line border-l py-2 pl-3"
        >
          <p className="text-caption text-fg-tertiary">Started {offset} after the run began.</p>
          <CallLists llmCalls={step.llm_calls} toolCalls={step.tool_calls} />
        </div>
      ) : null}
    </li>
  );
}

function StepDuration({
  step,
  state,
  offset,
}: {
  step: TraceStep;
  state: StepState;
  offset: string;
}) {
  const hidden = <span className="sr-only">, started {offset} after the run began</span>;
  if (state === "running")
    return (
      <span className="inline-flex items-center gap-1 text-small text-fg-secondary">
        <StateIcon name="CircleNotch" size={16} className="text-icon" />
        Running
        {hidden}
      </span>
    );
  if (state === "unfinished" || step.duration_ms === null)
    return (
      <span className="whitespace-nowrap text-right text-small text-fg">
        No end<span className="sr-only">{"\u00a0recorded"}</span>
        {hidden}
      </span>
    );
  return (
    <span className="tabular text-right text-small text-fg">
      {formatTraceDuration(step.duration_ms)}
      {hidden}
    </span>
  );
}

function StepStatus({ step, state }: { step: TraceStep; state: StepState }) {
  if (state === "error")
    return (
      <p className="flex items-start gap-1 text-small text-danger-fg">
        <span className="flex h-(--text-small--line-height) shrink-0 items-center">
          <StateIcon name="WarningOctagon" size={16} className="text-danger-icon" />
        </span>
        <span className="min-w-0 wrap-anywhere">
          Failed: <span className="font-mono">{step.error_type ?? "unknown error"}</span>
        </span>
      </p>
    );
  if (state === "unfinished")
    return (
      <p className="flex items-center gap-1 text-small text-attention-fg">
        <StateIcon name="Warning" size={16} className="text-attention-icon" />
        Did not finish
      </p>
    );
  if (state === "interrupted")
    return (
      <p className="flex items-center gap-1 text-small text-fg-secondary">
        <StateIcon name="HandPalm" size={16} className="text-icon" />
        Waiting for a person
      </p>
    );
  if (state === "other")
    return <p className="font-mono text-small text-fg-secondary wrap-anywhere">{step.status}</p>;
  return null;
}

function CallLists({
  llmCalls,
  toolCalls,
}: {
  llmCalls: TraceLLMCall[];
  toolCalls: TraceToolCall[];
}) {
  const llmId = useId();
  const toolId = useId();
  const sortedCalls = [...llmCalls].sort(
    (a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at),
  );
  const sortedTools = [...toolCalls].sort(
    (a, b) => Date.parse(a.started_at ?? "") - Date.parse(b.started_at ?? "") || 0,
  );
  const multiple = llmCalls.some((call) => call.attempt > 1);
  return (
    <>
      {sortedCalls.length > 0 ? (
        <div className="space-y-1.5">
          <p id={llmId} className="text-caption text-fg-secondary">
            LLM attempts
          </p>
          <ul aria-labelledby={llmId} className="space-y-2">
            {sortedCalls.map((call) => (
              <LLMAttempt key={call.id} call={call} showAttempt={multiple} />
            ))}
          </ul>
        </div>
      ) : null}
      {sortedTools.length > 0 ? (
        <div className="space-y-1.5">
          <p id={toolId} className="text-caption text-fg-secondary">
            Tool calls
          </p>
          <ul aria-labelledby={toolId} className="space-y-1">
            {sortedTools.map((tool, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: tool calls have no id and never reorder
              <ToolLine key={index} tool={tool} />
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function LLMAttempt({ call, showAttempt }: { call: TraceLLMCall; showAttempt: boolean }) {
  const purpose = purposeLabel(call.purpose);
  return (
    <li data-testid="trace-llm-call" className="min-w-0 space-y-0.5">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-small text-fg">
        <span className={cn("font-medium", !purpose.known && "font-mono")}>{purpose.text}</span>
        {showAttempt ? <span className="text-fg-secondary">· attempt {call.attempt}</span> : null}
        <span aria-hidden="true" className="text-fg-tertiary">
          ·
        </span>
        {call.model_used ? (
          <span className="min-w-0 font-mono text-fg-secondary wrap-anywhere">
            {call.model_used}
          </span>
        ) : (
          <span className="text-fg-secondary">No model answered</span>
        )}
        <AttemptStatus call={call} />
        {call.fallback_used ? <Tag>Fallback model</Tag> : null}
        {call.is_mock ? <Tag>Mock</Tag> : null}
      </p>
      <p
        data-testid="attempt-detail"
        className="min-w-0 text-caption text-fg-tertiary wrap-anywhere"
      >
        <MetaItems items={callDetailItems(call).map((text) => ({ text }))} />
      </p>
    </li>
  );
}

function AttemptStatus({ call }: { call: TraceLLMCall }) {
  if (call.status === "ok") return null;
  const text =
    call.status === "timeout"
      ? "Timed out"
      : call.status === "error"
        ? `Failed: ${call.error_type ?? "unknown error"}`
        : call.status;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-danger-fg">
      <StateIcon name="WarningOctagon" size={16} className="text-danger-icon" />
      <span className="wrap-anywhere">{text}</span>
    </span>
  );
}

function ToolLine({ tool }: { tool: TraceToolCall }) {
  return (
    <li className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-small text-fg-secondary">
      <span className="min-w-0 font-mono text-fg wrap-anywhere">{tool.tool}</span>
      <span aria-hidden="true" className="text-fg-tertiary">
        ·
      </span>
      <span className="tabular">
        {tool.started_at !== null && tool.duration_ms !== null
          ? formatTraceDuration(tool.duration_ms)
          : "No timing recorded"}
      </span>
      {tool.status === "error" ? (
        <span className="inline-flex min-w-0 items-center gap-1 text-danger-fg">
          <StateIcon name="WarningOctagon" size={16} className="text-danger-icon" />
          <span className="wrap-anywhere">
            Failed: <span className="font-mono">{tool.error_type ?? "unknown error"}</span>
          </span>
        </span>
      ) : null}
    </li>
  );
}

function Untraced({ trace }: { trace: TicketTrace }) {
  const headingId = useId();
  const groups = trace.untraced_llm_calls;
  const tools = trace.untraced_tool_calls;
  if (groups.length === 0 && tools.length === 0) return null;
  return (
    <section aria-labelledby={headingId} data-testid="trace-untraced" className="space-y-3">
      <h3 id={headingId} className="font-semibold text-body text-fg">
        Calls without a step
      </h3>
      {groups.map((group) => (
        <UntracedGroup
          key={`${group.purpose}-${group.step ?? "none"}`}
          label={purposeGroupLabel(group.purpose, group.step)}
          calls={group.llm_calls}
        />
      ))}
      {tools.length > 0 ? (
        <p className="text-small text-fg-secondary">
          Lookups:{" "}
          {tools.map((tool, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same tool can appear twice
            <span key={index}>
              {index > 0 ? ", " : null}
              {stepLabel(tool.step).text} (<span className="font-mono">{tool.tool}</span>)
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}

function UntracedGroup({ label, calls }: { label: string; calls: TraceLLMCall[] }) {
  const labelId = useId();
  const multiple = calls.some((call) => call.attempt > 1);
  return (
    <div className="space-y-1.5 border-line border-l pl-3">
      <p id={labelId} className="text-caption text-fg-secondary">
        {label}
      </p>
      <ul aria-labelledby={labelId} className="space-y-2">
        {calls.map((call) => (
          <LLMAttempt key={call.id} call={call} showAttempt={multiple} />
        ))}
      </ul>
    </div>
  );
}

function LookedUp({ calls, ticketStatus }: { calls: ToolCall[]; ticketStatus: TicketStatus }) {
  if (calls.length === 0) return null;
  return (
    <Disclosure
      summary="What the agent looked up"
      headingLevel={3}
      headingClassName="font-semibold text-body"
      meta={
        <MetaItems items={lookedUpMeta(calls.length, ticketStatus).map((text) => ({ text }))} />
      }
      className="min-w-0"
    >
      <ol className="space-y-3">
        {calls.map((call, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: tool calls have no id and never reorder
          <li key={index} className="space-y-1 border-line border-l-2 pl-3">
            <p className="font-medium font-mono text-small text-fg">{call.tool}</p>
            {Object.keys(call.input).length > 0 ? (
              <dl className="space-y-0.5">
                {Object.entries(call.input).map(([key, value]) => (
                  <div key={key} className="flex gap-2 font-mono text-caption">
                    <dt className="text-fg-tertiary">{key}:</dt>
                    <dd className="min-w-0 text-fg-secondary wrap-anywhere">
                      {String(value ?? "null")}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p className="plain-text text-small text-fg-secondary">{call.result}</p>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

function StaticHeading() {
  return (
    <h2 className="font-semibold text-heading">
      <span className="inline-flex min-h-6 items-center gap-1.5">
        <span aria-hidden="true" className="size-4 shrink-0" />
        {TITLE}
      </span>
    </h2>
  );
}

export function AgentTraceSkeleton() {
  return (
    <section aria-label={TITLE} data-testid="agent-trace" className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StaticHeading />
        <SkeletonRegion label="Loading the agent trace">
          <SkeletonBlock className="h-3 w-40" />
        </SkeletonRegion>
      </div>
    </section>
  );
}

const ERROR_CAUSE: Partial<Record<LoadErrorKind, string>> = {
  unavailable: "The database is unavailable.",
  unreachable: "The API can't be reached.",
  timeout: "The API took too long to answer.",
  not_configured: "The dashboard is not allowed to call the API.",
  not_found: "The API has no trace for this ticket.",
};

export const RENDER_ERROR_CAUSE = "Part of the trace could not be shown.";

export function traceErrorText(kind: LoadErrorKind): string {
  return traceErrorTextFor(ERROR_CAUSE[kind] ?? null);
}

function traceErrorTextFor(cause: string | null): string {
  return cause
    ? `The agent trace could not be loaded. ${cause}`
    : "The agent trace could not be loaded.";
}

function TraceErrorNotice({ ticketId, text }: { ticketId: string; text: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!pending && takeTraceFocus(ticketId)) buttonRef.current?.focus();
  }, [pending, ticketId]);
  useLayoutEffect(() => {
    const button = buttonRef.current;
    return () => {
      if (button && button.ownerDocument.activeElement === button) requestTraceFocus(ticketId);
    };
  }, [ticketId]);
  return (
    <section aria-label={TITLE} data-testid="agent-trace" className="min-w-0 space-y-2">
      <StaticHeading />
      <Notice tone="danger" compact>
        <span data-testid="trace-error">{text}</span>{" "}
        <button
          ref={buttonRef}
          type="button"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (pending) return;
            requestTraceFocus(ticketId);
            startTransition(() => router.refresh());
          }}
          className={cn(linkClasses, "aria-disabled:cursor-not-allowed")}
        >
          Try again
        </button>
      </Notice>
    </section>
  );
}

export function AgentTraceError({ ticketId, kind }: { ticketId: string; kind: LoadErrorKind }) {
  return <TraceErrorNotice ticketId={ticketId} text={traceErrorText(kind)} />;
}

type BoundaryProps = { ticketId: string; resetKey: number | null; children: ReactNode };
type BoundaryState = { failed: boolean; resetKey: number | null };

export class TraceErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    if (props.resetKey === state.resetKey) return null;
    return { failed: false, resetKey: props.resetKey };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("The agent trace could not be rendered", error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <TraceErrorNotice
        ticketId={this.props.ticketId}
        text={traceErrorTextFor(RENDER_ERROR_CAUSE)}
      />
    );
  }
}
