# Architecture

This document describes how Support Copilot is put together: the services, the path of one email from the mailbox to a sent reply, the agent graph, and the two state machines that decide what a person must approve and what may be emailed. The diagrams were drawn from the code in `api/app/agent/`, `api/app/intake/`, `api/app/outbox/`, `api/app/tickets/` and the SQL migrations in `api/migrations/`. The reasoning behind each choice is in the ADRs under [`docs/adr/`](adr/).

## 1. Services and trust boundaries

```mermaid
flowchart LR
    customer(["Customer mailbox"])
    operator(["Operator's browser"])

    subgraph n8n ["n8n"]
        intakeWf["email-intake workflow<br/>IMAP trigger"]
        outboxWf["reply-outbox workflow<br/>every minute, SMTP"]
    end

    subgraph web ["web: Next.js dashboard (BFF)"]
        pages["Server Components<br/>and Server Actions"]
    end

    subgraph api ["api: FastAPI"]
        intake["/webhooks/email<br/>/webhooks/test-form"]
        runner["IntakeRunner<br/>background runs"]
        agent["TicketAgent<br/>LangGraph graph"]
        dash["/tickets /stats<br/>/reports/weekly /dashboard"]
        outbox["/outbox/claim<br/>/outbox/{id}/result"]
        chat["ChatClient<br/>retries, fallback, call log"]
        orders["OrdersProvider<br/>seed Shopify-style orders"]
        sched["Schedulers: nightly weekly report,<br/>daily demo reset (DEMO_MODE only)"]
    end

    db[("PostgreSQL 17 + pgvector<br/>tickets, policy_chunks,<br/>llm_calls, agent_runs, agent_steps,<br/>weekly_reports, LangGraph checkpoints")]
    llm[["OpenRouter via LiteLLM<br/>or deterministic mock"]]

    customer -->|email| intakeWf
    intakeWf -->|"HMAC: WEBHOOK_SECRET"| intake
    operator -->|"session cookie"| pages
    pages -->|"Bearer DASHBOARD_API_TOKEN<br/>+ X-Copilot-Actor"| dash
    pages -->|"HMAC: TEST_FORM_SECRET"| intake
    intake --> runner --> agent
    agent --> chat --> llm
    agent --> orders
    agent -->|"policy search, checkpoints"| db
    dash --> agent
    dash --> db
    intake --> db
    chat -->|"one row per attempt"| db
    sched --> db
    outboxWf -->|"HMAC: OUTBOX_SECRET"| outbox
    outbox --> db
    outboxWf -->|SMTP| customer
```

Each caller holds only its own credentials ([ADR 0007](adr/0007-dashboard-access.md)):

| Caller | Credential | Reaches |
|---|---|---|
| n8n, intake | HMAC with `WEBHOOK_SECRET` | `POST /webhooks/email` |
| n8n, outbox | HMAC with `OUTBOX_SECRET` | `POST /outbox/claim`, `POST /outbox/{ticket_id}/result` |
| Dashboard server, test form | HMAC with `TEST_FORM_SECRET` | `POST /webhooks/test-form` (spend-capped) |
| Dashboard server | `Authorization: Bearer DASHBOARD_API_TOKEN` | `/tickets/**`, `/stats`, `/reports/weekly/**`, `/policies/**`, `/mock-shopify/**`, `/dashboard/**` |
| Anyone | none | `/health`, `/health/ready`, and the API docs unless `APP_ENV=production` |

The browser talks only to the Next.js server. The API publishes on `127.0.0.1` in docker-compose and is meant to stay on a private network.

Signed requests carry `X-Copilot-Timestamp` and `X-Copilot-Signature: v1=<hex>`, where the signature is HMAC-SHA256 over `v1:{timestamp}:{METHOD}:{path}:{raw body}`. The body is parsed only after the signature and the 300-second timestamp window are checked ([ADR 0005](adr/0005-signed-intake-and-outbox.md), `app/intake/signing.py`).

## 2. One email, end to end

```mermaid
sequenceDiagram
    autonumber
    participant C as Customer
    participant N as n8n
    participant A as API
    participant G as LangGraph agent
    participant D as Postgres
    participant W as Dashboard (BFF)
    participant O as Operator

    C->>N: email arrives (IMAP)
    N->>A: POST /webhooks/email (signed)
    A->>D: insert ticket, status received (message_id is the idempotency key)
    A-->>N: 202 Accepted
    A->>G: start(ticket) in the background
    G->>D: checkpoint after every node
    alt policy gate returns no reasons
        G->>D: auto_approved, composed reply, reply_status pending
    else one or more reasons
        G->>D: awaiting_approval, graph paused at human_approval
        O->>W: approve, edit or reject
        W->>A: POST /tickets/{id}/decision (token + actor)
        A->>G: resume(decision)
        G->>D: approved (reply_status pending) or rejected
    end
    N->>A: POST /outbox/claim (signed, every minute)
    A->>D: pending to sending, FOR UPDATE SKIP LOCKED
    A-->>N: replies to send
    N->>C: reply over SMTP, to the From address
    N->>A: POST /outbox/{id}/result (signed)
    A->>D: sending to sent or failed
```

Only tickets whose `source` is `n8n` are ever queued for email. Test-form, demo and eval tickets go through the same agent, but their reply is shown in the dashboard only.

## 3. The agent graph

`app/agent/graph.py` builds a LangGraph `StateGraph` with nine nodes, three conditional edges and one `interrupt()`. Node names below are the names registered with `builder.add_node`.

```mermaid
flowchart TD
    START([START]) -->|"the ticket has attachments"| read_documents
    START -->|otherwise| classify
    read_documents --> classify
    classify -->|"order number stated, attachments, or category is<br/>order_status, refund, return or complaint"| lookup_order
    classify -->|otherwise| search_policies
    lookup_order --> search_policies
    search_policies --> draft_reply
    draft_reply --> compose_reply
    compose_reply --> policy_gate
    policy_gate -->|"approval_required is false<br/>(no reason codes)"| finalize
    policy_gate -->|"approval_required is true"| human_approval
    human_approval -->|"interrupt(); resumed with<br/>the operator's decision"| finalize
    finalize --> END([END])
```

| Node | Kind | What it does |
|---|---|---|
| `read_documents` | LLM, structured output | Reads each pending attachment in a separate, time- and memory-limited process (`app/documents/read_worker.py`): the PDF text layer first, a vision call for scans and photos (`app/documents/extraction.py`). Saves the fields, deletes the file's bytes, and runs the injection detector on the text. Only visited when the ticket has attachments. |
| `classify` | LLM, structured output | Category, confidence, stated order number and a one-line intent. Also runs the prompt-injection detector on the raw ticket. |
| `lookup_order` | tool | `lookup_order` by the stated number, or by a document's order number when the email states none and that field is sure or confirmed, else `find_orders_by_email` for the sender's latest order. Records "not found" and an email mismatch, and withholds a mismatched order from the draft. Then checks each document's fields against the order in code (`app/documents/checks.py`) and saves a verdict for each. |
| `search_policies` | tool | Cosine search over `policy_chunks` with pgvector, `k = 4`. |
| `draft_reply` | LLM, structured output | Draft reply, cited chunk IDs and a short decision summary. Gets only sure or confirmed document values, as a structured block, never a document's text. Citations that were not retrieved are dropped and flagged. |
| `compose_reply` | code | For `order_status` (the customer's own named order) or `product_question` (a verbatim FAQ chunk the draft also cited), builds a reply from verified material. This is the only text that can go out without a person. |
| `policy_gate` | code | `approval_reasons()` in `app/agent/gate.py`, a pure function. An empty list means auto-approve. |
| `human_approval` | `interrupt()` | Pauses the run. The state is already checkpointed in Postgres, so the pause survives a restart. |
| `finalize` | code | `auto_approved` with the composed reply; `approved` with the draft or the operator's edit; `rejected` with no reply. Refuses to auto-approve without a composed reply, and refuses to finish an approval-required run without a recorded decision. |

Each ticket is one LangGraph thread (`thread_id` is the ticket id), stored by `AsyncPostgresSaver` in the same database. `TicketAgent.resume` checks that the thread is paused at `human_approval` before it applies a decision; `TicketAgent.finish` completes a run whose decision was checkpointed before a crash. A failing node raises `AgentNodeError` with a short, safe message and the ticket becomes `failed`.

### The policy gate's reason codes

Any one of these holds a ticket for a person (`ApprovalReason` in `app/agent/schemas.py`):

| Group | Codes |
|---|---|
| Money | `refund_request`, `money_in_ticket`, `money_in_draft`, `draft_promises_money` |
| Who may answer | `model_written_reply` (no code-composed reply exists), `category_not_auto_approvable`, `low_confidence`, `unrecognized_request` (a sentence of the ticket is not something the composed reply answers), `complaint`, `non_english` |
| Security | `prompt_injection_suspected`, `credential_language`, `mixed_script` |
| Orders | `order_not_found`, `order_email_mismatch`, `delivery_overdue` |
| Grounding | `invalid_citations`, `no_citations`, `draft_unverified_content` |
| Documents | `has_document` (every ticket with an attachment, in this first version), `document_needs_review` (a used field is unsure and not confirmed), `document_unreadable` (failed, unsupported or too large), `document_amount_mismatch` (a document's total or currency differs from the order) |

Whether a document field is sure is decided by code, never by the model: the order number must exist and belong to the sender (and agree with the email), the total and currency must match the order, the date must fall within 120 days of it ([design](design/document-extraction.md)).

The classifier's category and confidence are only two of these inputs. A misclassified money request is still held by the money detectors, the ticket allow-list (`unrecognized_request`) or the absence of a composed reply. The eval suite's scripted-classifier pass tests exactly that ([ADR 0003](adr/0003-why-langgraph.md), [`evals/README.md`](../evals/README.md)).

## 4. Ticket status

`tickets.status` (migration `0003_tickets.sql`) moves like this. Every transition is a single SQL statement or a row lock, so two workers cannot process or decide the same ticket twice.

```mermaid
stateDiagram-v2
    [*] --> received: ticket created (webhook, test form or demo seed)
    received --> processing: process_ticket claims it
    failed --> processing: retried by process_pending or reprocess
    processing --> received: run cancelled during shutdown
    processing --> auto_approved: no reason codes
    processing --> awaiting_approval: one or more reason codes
    processing --> failed: a node failed
    awaiting_approval --> received: a document correction reprocesses it
    awaiting_approval --> approved: approve or edit
    awaiting_approval --> rejected: reject
    auto_approved --> [*]
    approved --> [*]
    rejected --> [*]
```

- The claim is `UPDATE ... WHERE status IN ('received', 'failed')`; any other status leaves the ticket alone.
- A decision locks the row (`SELECT ... FOR UPDATE`) from the status check until the result is saved. A second decision gets 409. Approve and edit also get 409 (`document_fields_unconfirmed`) while a used document field is unsure and unconfirmed.
- Confirming or correcting document fields (`POST /tickets/{id}/documents/{document_id}/confirm`) locks the ticket the same way. When a value changes, or an unsure document order number is confirmed for an email that stated none, the same transaction sets the ticket back to `received` with `reprocessed_by`, and the runner processes it again with the stored fields (the file itself is gone).
- `decision_action` records how the ticket ended: `auto`, `approve`, `edit` or `reject`. `decided_by` is `policy_gate` for automatic approvals and the operator's display name otherwise.
- On startup the API schedules webhook tickets left in `received`, and tickets of any source handed back by a document correction (`received` with `reprocessed_at`). A ticket left in `processing` by a hard kill is reset by hand (see the [intake runbook](runbooks/intake.md)).

## 5. Reply delivery (the outbox)

`tickets.reply_status` (migration `0005_reply_outbox.sql`, `app/outbox/`) is separate from the ticket status. Delivery is at most once: nothing that was handed to n8n is handed out again without a person deciding so.

```mermaid
stateDiagram-v2
    [*] --> none
    none --> pending: approved or auto_approved, source n8n, DEMO_MODE off (same UPDATE as the decision)
    pending --> sending: POST /outbox/claim
    sending --> sent: result sent = true
    sending --> failed: result sent = false
    failed --> pending: operator retries
    sending --> pending: operator retries, claim at least 15 minutes old
    sent --> [*]
```

- `delivery_columns()` in `app/tickets/service.py` is the one place that queues a reply. A check constraint repeats the rule in the database: anything other than `none` needs an approved ticket with a final reply and `source = 'n8n'`. Rejected, test-form, demo and eval tickets stay `none`.
- A claim takes up to `limit` pending replies (1 to 20, default 10) with `FOR UPDATE SKIP LOCKED`, oldest decision first, and records the `claim_id`. Repeating a claim id returns that claim's replies still in `sending` and never claims more.
- A result must name the current claim id. Repeating the same result is a no-op; a different result, or a result for an old claim, is a 409.
- There is no timeout-based reclaim. If n8n sent the email and crashed before reporting, an automatic retry would email the customer twice. The dashboard shows stuck and failed replies, and an operator's retry is recorded in `reply_retried_by`.
- The reply goes to the ticket's stored From address. The intake payload has no `Reply-To` field and rejects unknown fields.
- With `DEMO_MODE=true` nothing is ever sent: an approved n8n reply stays `none` with the reason in `reply_error`, `/outbox/claim` always answers an empty list and an operator's retry is refused ([ADR 0009](adr/0009-public-demo-safeguards.md)).

## 6. Retrieval

- 9 markdown policies in `api/seed/policies/` are split by heading into chunks of at most 800 characters (72 chunks). Chunk IDs are `<doc slug>#<heading slug>`.
- `policy_chunks.embedding` is an undimensioned `vector`, keyed by `(id, embedding_model)`, so a mock model (2048 dimensions) and a real one (1536) can sit side by side. Search always filters on the active model.
- Search is exact: `ORDER BY embedding <=> query` with no ANN index. At 72 rows per model this takes well under a millisecond and never misses a neighbour. [ADR 0002](adr/0002-rag-design.md) records when to add HNSW.
- Ingestion is idempotent and runs in the Docker entrypoint after migrations: only new or changed chunks are embedded.
- Tickets store each cited chunk with its text and content hash, so the dashboard can mark a citation whose policy text has since changed.

## 7. LLM calls and observability

- Every chat call goes through `ChatClient.complete()` (`app/llm/chat.py`): LiteLLM to OpenRouter in real mode, a deterministic function in mock mode. The answer is validated against a Pydantic model; an invalid answer gets one more attempt.
- Transient errors are retried with full-jitter exponential backoff, then an optional fallback model gets one attempt, all inside a 90-second deadline per call ([ADR 0004](adr/0004-observability-and-resilience.md)).
- Every attempt, including retries, fallbacks and mock calls, is one row in `llm_calls`: purpose (`document_extraction` for reading attachments, traced under the `read_documents` step), models requested and used, tokens, cost and its source, latency, status and error class. An unknown cost is stored as null, never as zero. Prompt and completion text, customer details and provider error messages are not logged.
- A daily budget (`LLM_DAILY_BUDGET_USD`, `app/llm/daily_budget.py`) is checked before every real attempt, including retries, the fallback model and embedding batches. Once today's logged spend reaches it, no real call is made and the ticket fails with `failure_reason = 'llm_budget'`, ready to reprocess after midnight UTC. Calls with an unknown price count at a small estimate, and a spend that cannot be read refuses the call ([ADR 0009](adr/0009-public-demo-safeguards.md)).
- Each agent run is traced in our own tables, not in a hosted tracer (those store prompts, and ours contain customer email). `agent_runs` holds one row per run of a ticket: `process` (the first recorded run), `reprocess` (a later processing run on the same ticket) or `resume` (the run after a human decision), with its start, duration and how it ended: the ticket status it produced, `failed`, or `cancelled` (stopped on shutdown; the ticket goes back to `received`). `agent_steps` holds one row per graph node that ran: start, duration, `running`, `ok`, `error` (class name only) or `interrupted` (paused for approval), and the tool calls the node made (tool name, start, duration, status; never their input or result). The wrapper around every node (`guarded` in `app/agent/graph.py`) records the step and sets context variables (`app/trace/context.py`) that `llm_calls.run_id` and `llm_calls.step` are filled from, so each LLM attempt links to its run and step without guessing by time. A processing run is inserted when it starts (one retry), after closing any run of the same ticket still marked `running` (and its running steps) as `failed` with `Abandoned`. Each step row is written as the node starts (`running`) and again as it ends, so a run in progress shows the steps finished so far; after a failed step write the run stops writing live and its steps are saved at the end. The run's final status and steps are written in the same transaction as the ticket's new status (in a savepoint, so a tracing error cannot undo the ticket), so the trace is never behind the ticket; if that write fails, the run is saved again on its own afterwards, re-linking calls logged while its row was missing. A resume run is written at the end only, on the decision's own connection inside its transaction: that transaction holds the ticket row `FOR UPDATE`, and a row referencing the ticket written from another connection would wait for that lock (the foreign-key check takes `FOR KEY SHARE`) while the transaction waits for the agent, a deadlock Postgres cannot see. A resume that fails is rolled back with the decision and saved afterwards on a new connection, once the lock is gone. Tracing errors are logged and never fail a ticket. The trace endpoint reads everything in one `REPEATABLE READ READ ONLY` transaction. Deleting a ticket deletes its runs and steps (cascade); its `llm_calls` rows lose `ticket_id` and `run_id` but keep counting for the budget.
- `GET /tickets/{id}/trace` returns runs, their steps, and under each step its LLM attempts and tool calls, plus totals (agent wall time, tokens, cost; cost is null if any attempt has an unknown price, which here also covers a successful real attempt that reported neither usage nor price). It holds no prompt, reply or customer text. Calls of a running run whose step row is missing appear under that run as a `running` step; every other call not tied to a recorded step is listed in `untraced_llm_calls`, grouped by purpose. Tickets processed before step timings existed answer with `timings_available: false` and only those groups.
- `/stats` aggregates these live; the weekly report (`app/analytics/`, Pandas) stores a Monday-to-Monday snapshot in `weekly_reports`, regenerated nightly at `REPORT_HOUR_UTC` ([ADR 0006](adr/0006-analytics-and-baseline.md)).

## 8. Where the code lives

| Concern | Path |
|---|---|
| Agent graph, nodes, state | `api/app/agent/graph.py`, `nodes.py`, `state.py`, `schemas.py` |
| Policy gate, composer, ticket allow-list, injection detector | `api/app/agent/gate.py`, `compose.py`, `ticket_scope.py`, `safety.py` |
| Signed intake and background runs | `api/app/intake/signing.py`, `routes.py`, `runner.py` |
| Attachments: intake limits, reading, extraction, checks, confirmation | `api/app/documents/` (samples in `api/seed/documents/`, made by `make_samples.py`; [ADR 0011](adr/0011-document-extraction-dependencies.md)) |
| Ticket service (create, process, decide) | `api/app/tickets/service.py`, `repository.py` |
| Outbox | `api/app/outbox/service.py`, `repository.py`, `routes.py` |
| Dashboard token and actor header | `api/app/auth/` |
| Retrieval | `api/app/rag/` |
| LLM client, retries, call log, daily budget | `api/app/llm/` (`daily_budget.py` for the budget) |
| Agent run trace (step timing, trace endpoint) | `api/app/trace/` |
| Public demo reset and scheduler | `api/app/demo/` |
| Orders interface and seed provider | `api/app/orders/provider.py`, `api/seed/orders.json` |
| Weekly report and scheduler | `api/app/analytics/` |
| Baseline classifier | `api/app/ml/` |
| Schema | `api/migrations/*.sql` |
| Dashboard BFF (API client, session) | `web/lib/server/api.ts`, `web/lib/server/session.ts` |
| n8n workflows | `n8n/workflows/email-intake.json`, `n8n/workflows/reply-outbox.json` |
