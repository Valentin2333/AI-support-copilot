from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.llm.call_log import CallStatus, CostSource, Purpose
from app.trace.context import RunKind, RunStatus, StepName, StepStatus, ToolStatus


class TraceLLMCall(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "One LLM attempt (retries and fallbacks are separate attempts). Never holds "
                "prompt or answer text."
            )
        },
    )

    id: UUID
    purpose: Purpose
    model_requested: str
    model_used: str | None = Field(description="The model that answered; null if none did.")
    provider: str | None
    attempt: int = Field(description="1 for the first attempt of a call, then 2, 3, ...")
    fallback_used: bool = Field(description="True if the fallback model was asked.")
    status: CallStatus
    error_type: str | None = Field(description="Error class name only, never its message.")
    latency_ms: int
    prompt_tokens: int | None
    completion_tokens: int | None
    total_tokens: int | None
    tokens_estimated: bool = Field(description="True if the counts are a mock-mode estimate.")
    cost_usd: float | None = Field(description="Null when the price is unknown, never 0.")
    cost_source: CostSource | None
    is_mock: bool
    recorded_at: datetime = Field(description="When the attempt was logged (at its end).")


class TraceToolCall(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "One tool the agent called. Its input and result are not included."
        },
    )

    tool: str = Field(description="lookup_order, find_orders_by_email or search_policies.")
    started_at: datetime | None = Field(description="Null for tickets traced before timings.")
    duration_ms: int | None = Field(description="Null for tickets traced before timings.")
    status: ToolStatus | None = Field(description="Null for tickets traced before timings.")
    error_type: str | None = Field(description="Error class name only, when status is error.")


class TraceStep(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"description": "One node of the agent graph, as it ran in a run."},
    )

    step: StepName
    started_at: datetime
    duration_ms: int | None = Field(description="Null while the step is running.")
    status: StepStatus = Field(
        description=(
            "'running' while the step runs (its tool calls appear when it ends); "
            "'interrupted' means the run paused here for a human decision."
        )
    )
    error_type: str | None = Field(description="Error class name only, when status is error.")
    llm_calls: list[TraceLLMCall]
    tool_calls: list[TraceToolCall]


class TraceRun(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "One pass of the agent over the ticket: 'process' for the first recorded run, "
                "'reprocess' for a later processing run on the same ticket, 'resume' for the "
                "run after a human decision."
            )
        },
    )

    id: UUID
    kind: RunKind
    status: RunStatus = Field(
        description=(
            "How the run ended: the ticket status it produced (awaiting_approval, "
            "auto_approved, approved, rejected), or 'failed' when a step, saving the result or "
            "the API failed (error_type says which; 'Abandoned' for a run the API never "
            "finished, closed when the ticket ran again), or 'cancelled' when the API stopped it "
            "on shutdown (a processing run's ticket goes back to received; a resume run's "
            "ticket stays awaiting approval). 'running' while it runs."
        )
    )
    error_type: str | None = Field(
        description="When failed: the failing step's error class, or the run's own."
    )
    started_at: datetime
    duration_ms: int | None = Field(
        description=(
            "Null while running. Agent time only, not the time spent saving the result. For "
            "an abandoned run: the time until its last logged LLM call, or 0."
        )
    )
    steps: list[TraceStep] = Field(description="In the order they ran.")


class UntracedLLMCalls(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "LLM calls of one purpose that are not tied to a recorded step: calls made "
                "before step timings existed, or outside the agent (the evaluation judge)."
            )
        },
    )

    purpose: Purpose
    step: StepName | None = Field(
        description="The step that makes calls of this purpose; null for calls outside the agent."
    )
    llm_calls: list[TraceLLMCall]


class UntracedToolCall(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "A tool call of the ticket's last run, from before step timings."
        },
    )

    tool: str
    step: StepName


class TraceTotals(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": "Sums over the whole ticket, every LLM attempt included."
        },
    )

    runs: int
    wall_time_ms: int | None = Field(
        description=(
            "Sum of the finished runs' durations: time the agent worked, not the time the "
            "ticket waited for a person. Null when no run has finished."
        )
    )
    llm_calls: int
    llm_errors: int = Field(description="Attempts with status error or timeout.")
    llm_latency_ms: int = Field(description="Sum of all attempts' latencies.")
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    tokens_estimated: bool = Field(description="True if any count is a mock-mode estimate.")
    cost_usd: float | None = Field(
        description=(
            "Sum of the costs; null if any attempt has an unknown price (see "
            "calls_without_cost), never 0 for an unknown price."
        )
    )
    known_cost_usd: float = Field(
        description=(
            "Sum of the known per-attempt costs (0 when none is known). Equals cost_usd when "
            "every price is known; a lower bound when cost_usd is null."
        )
    )
    calls_without_cost: int = Field(
        description=(
            "Attempts with no known price that may have cost something: those with tokens, "
            "and successful ones that reported neither usage nor price."
        )
    )


class TicketTrace(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "How the agent worked on one ticket: its runs, each run's steps, and each "
                "step's LLM and tool calls. Holds no prompt, reply or customer text."
            )
        },
    )

    ticket_id: UUID
    timings_available: bool = Field(
        description=(
            "False when no run of this ticket was recorded (tickets processed before step "
            "timings existed): only the untraced calls are known."
        )
    )
    runs: list[TraceRun] = Field(description="Oldest first.")
    untraced_llm_calls: list[UntracedLLMCalls] = Field(
        description="Calls not tied to a recorded step, grouped by purpose."
    )
    untraced_tool_calls: list[UntracedToolCall] = Field(
        description="Tool names of the last run, when no processing run was recorded."
    )
    totals: TraceTotals
