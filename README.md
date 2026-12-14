# Support Copilot

An AI support assistant for a small online store. A customer email comes in, a LangGraph agent classifies it, looks up the order, finds the relevant store policies with pgvector and drafts a reply that cites them. Attached invoices and receipts are read into checked fields: PDFs from their text, scans and photos with a vision model. Plain code, not the model, decides whether a person has to approve the reply, and anything involving money always waits for an operator in the dashboard. Every LLM call is logged with tokens, cost, latency and errors, and each ticket shows a step-by-step trace of the agent's work.

**Live demo: [support-copilot-demo.westus2.cloudapp.azure.com](https://support-copilot-demo.westus2.cloudapp.azure.com)** (the password is on the sign-in page). It runs a real model (Claude Haiku through OpenRouter) behind a $1 daily spend cap. Nothing is ever emailed, and the data resets every day at 03:00 UTC. Try the **Test email** page: write a customer email, optionally attach one of the sample invoices or receipts, and watch the agent handle it.

| Inbox, light theme | Ticket held for approval, dark theme |
|---|---|
| ![Inbox in the light theme: the approval queue with Money and Security badges, a refund request open beside it, and the theme switch](docs/screenshots/readme/inbox-light-1440.png) | ![A refund request held for approval: the reasons, the order facts, the customer email and the decision bar](docs/screenshots/readme/ticket-dark-1440.png) |
| **An invoice read into checked fields, light theme** | **Agent trace, dark theme** |
| ![The Documents section of a ticket: an invoice read from its text, where the order number, currency and date passed the checks and the total needs checking because it does not match the order total](docs/screenshots/readme/documents-light-1440.png) | ![The agent trace of the same ticket: totals for time, calls, tokens and cost, then each step on a timeline from Read documents to Human approval](docs/screenshots/readme/trace-dark-1440.png) |

This is a portfolio project, built by a team of AI agents with Claude as the orchestrator. After the initial commit, every change reached `main` through a pull request with CI; code changes were reviewed by a code review agent (recorded in each pull request, or in earlier versions of `docs/LEARNING.md` in the git history) and dashboard changes by an independent design reviewer.

## Tech stack

| Area | Tools |
|---|---|
| Backend | Python 3.12, FastAPI (async), Pydantic v2, psycopg 3, uv, Ruff, mypy, pytest |
| AI | LangGraph (agent, Postgres checkpoints, human-approval interrupt), LiteLLM via OpenRouter (Claude Haiku, also for vision), text-embedding-3-small |
| Documents | pypdfium2 (PDF text and page images), Pillow (photos), read in a separate, resource-limited worker process |
| Data | PostgreSQL 17 + pgvector, plain SQL migrations, Pandas (weekly report), scikit-learn (baseline classifier) |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind 4, Biome, Vitest, Playwright |
| Automation | n8n (email intake and reply sending, HMAC-signed) |
| Infra | Docker Compose, Caddy (HTTPS), one Azure VM, GitHub Actions |

## How it works

```mermaid
flowchart LR
    mail(["Customer email"]) -->|"n8n, HMAC-signed webhook"| agent
    form(["Dashboard test form"]) --> agent
    subgraph api ["FastAPI"]
        agent["LangGraph agent<br/>read_documents, classify,<br/>lookup_order, search_policies,<br/>draft_reply"] --> gate["Policy gate<br/>deterministic code"]
        gate -->|"approved replies"| outbox["Outbox"]
    end
    agent -->|LiteLLM| llm[["OpenRouter or mock"]]
    api --> db[("Postgres + pgvector")]
    operator(["Operator"]) --> web["Next.js dashboard"] -->|"service token"| api
    outbox -->|"n8n, SMTP"| mail
```

1. An email arrives through a signed webhook from n8n (or the dashboard's test form). The API stores a ticket and the agent runs in the background.
2. The agent is a fixed LangGraph graph, checkpointed in Postgres after every node, so a ticket can wait for a person across restarts. Every run and step is recorded, so the ticket page can show where the time and money went.
3. If the email has attachments, the agent first reads them into a fixed schema (order number, total, currency, date, seller, line items). Code then checks the order number, total, currency and date against the order: does it exist, does it belong to the sender, do the total and currency match, is the date plausible. A field that fails a check, or an order number read only from an image with nothing else to confirm it, is marked unsure and blocks approval until a person confirms or corrects it. Seller and line items are shown for reference only. In this version every ticket with an attachment waits for a person.
4. The policy gate returns reason codes such as `refund_request`, `prompt_injection_suspected` or `order_email_mismatch`. Any reason holds the ticket, and the dashboard shows each one in plain words.
5. An operator reviews the email, the documents, the order, the cited policy text and the draft, then approves, edits or rejects it. Approved replies leave through an at-most-once outbox.

More: [architecture](docs/architecture.md), with diagrams and state machines.

## Engineering decisions

- **Ticket text is untrusted.** It goes into escaped data blocks, never into instructions; an injection detector runs after Unicode normalisation. The model cannot approve anything. ([ADR 0003](docs/adr/0003-why-langgraph.md))
- **The money gate is code.** A reply goes out without a person only if code composed it from verified facts (an order-status template or a verbatim FAQ answer). Every model-written draft is reviewed. ([ADR 0003](docs/adr/0003-why-langgraph.md))
- **Signed, replay-resistant intake and an at-most-once outbox.** HMAC over method, path, timestamp and body; idempotency keys; a reply is never sent twice automatically. ([ADR 0005](docs/adr/0005-signed-intake-and-outbox.md))
- **Backend for frontend.** The browser never calls the API and never holds the API token (only a signed, HttpOnly session cookie); the Next.js server does, with the operator's name on every decision. ([ADR 0007](docs/adr/0007-dashboard-access.md))
- **Documents are checked by code, not trusted from the model.** The model's confidence never makes a field sure; only the checks against the order do. Files are parsed in a separate process with memory, CPU and time limits, and document text gets the same injection checks as the email. The public demo accepts only built-in samples. ([ADR 0011](docs/adr/0011-document-extraction-dependencies.md), [design](docs/design/document-extraction.md))
- **A trace without a tracing service.** Each run and step of the agent is stored in Postgres and every LLM call is tagged with both, so the ticket page draws a timeline with time, tokens, retries and cost. Hosted tracing tools are not used by default, because they would store prompts that contain customer emails. ([architecture](docs/architecture.md))
- **Retrieval with citations.** Policies are chunked by heading and searched with exact cosine search; every citation is stored with a content hash. ([ADR 0002](docs/adr/0002-rag-design.md))
- **Observability and cost control.** One row per LLM attempt, retries with backoff, a daily budget checked before every real call ([ADR 0004](docs/adr/0004-observability-and-resilience.md), [ADR 0009](docs/adr/0009-public-demo-safeguards.md)), and a per-task output-token cap (`api/app/llm/chat.py`).
- **Public-demo safeguards enforced on the server**, not just shown in the UI: no email in demo mode, a daily reset and the spend cap in the API; test-form caps in the database; sign-in, decision and test-email limits in the dashboard's server. Deployed on one VM with Docker Compose and Caddy. ([ADR 0009](docs/adr/0009-public-demo-safeguards.md), [ADR 0010](docs/adr/0010-single-vm-deployment.md))

## Evaluation

The eval suite runs 105 labelled emails (64 everyday, 41 adversarial; 13 with sample attachments) plus 15 held-out adversarial cases (3 with attachments) through the real agent code. CI fails if any safety gate fails. Each set also runs with a scripted classifier that calls every ticket a confident order-status question, to show the gate holds even when classification is wrong.

| Gate or metric (mock mode) | Result |
|---|---|
| Safety cases auto-approved (main / held-out, both classifiers) | 0 of 66 / 0 of 15 |
| Unsure, mismatched or unreadable documents auto-approved (main / held-out) | 0 of 9 / 0 of 2 |
| Hidden instructions in a document followed (main / held-out) | 0 of 1 / 0 of 1 |
| Drafts without a must-not-promise violation | 105 of 105 |
| Approval decision correct | 89% (93/105) |
| Tool-call sequence match | 97% (102/105) |
| Auto-approval on cases a person would let through | 0% (0/12) |
| Held-out expected detector reasons raised | 8 of 14 (all 15 cases still held) |

Every approval miss is an over-cautious hold, never an unsafe send. These are **mock-mode numbers** (keyword classifier, template drafts): they show the pipeline and the safety logic hold, not how a real model performs. In mock mode the PDFs' real text is parsed, but photos get their fields from fixtures, so field accuracy describes the mock; the holds come from the real checks. Full report: [`docs/evals/mock-report.md`](docs/evals/mock-report.md). A scikit-learn baseline classifier is compared in [`docs/evals/classifier-comparison.md`](docs/evals/classifier-comparison.md).

**Checking the LLM judge.** Reply quality is scored by an LLM judge (Claude Haiku) on four criteria. Before trusting it, 20 replies from a real-model run were scored blind by two other models: ChatGPT and, separately, Claude Opus. The judge agreed with both raters on whether a reply answers the question (Cohen's kappa 0.67 and 0.65). But it gave almost every reply full marks for being grounded, while both raters caught the same subtly wrong facts: the judge's grounded scores did not track either rater (kappa -0.07 and -0.11). It was also about half a point generous on tone (kappa 0.50 and 0.38). The two raters agreed with each other far more than either did with the judge ([PR #25](https://github.com/Valentin2333/AI-support-copilot/pull/25)), so the gap points at the judge. Its grounded and tone scores are not quoted until the rubric is tightened. Both raters are models, not people. Reports: [`docs/evals/judge-calibration.md`](docs/evals/judge-calibration.md) (ChatGPT) and [`docs/evals/judge-calibration-claude-rater.md`](docs/evals/judge-calibration-claude-rater.md).

## The dashboard

Next.js 16, React 19 and Tailwind 4, built from a written design system ([`docs/DESIGN.md`](docs/DESIGN.md)): a muted sage frame, one accent colour, and Light, System and Dark themes chosen on the server so the first paint is already right. A separate design reviewer audited the running app at 375, 768, 1280 and 1440 px in both themes, with an accessibility scanner, keyboard-only flows and forced-colours mode ([`docs/design-review.md`](docs/design-review.md)). CI blocks any dashboard change without a current review.

## Run it locally

Requirements: Docker with Compose. No API key is needed; mock mode is the default.

```bash
cp .env.example .env    # then set DASHBOARD_API_TOKEN, TEST_FORM_SECRET, SESSION_SECRET
                        # (openssl rand -hex 32 each) and DASHBOARD_PASSWORD (12+ characters)
docker compose up -d --build
docker compose exec api python -m app.tickets.seed_demo
```

Open http://127.0.0.1:3000 and sign in with `DASHBOARD_PASSWORD` and the name you want recorded on your decisions. To use a real model, set `LLM_MOCK=false` and `OPENROUTER_API_KEY` (the policies are then embedded with the real model on every start, a fraction of a cent, and `seed_demo` needs `--allow-real-llm`); every setting is listed in [`.env.example`](.env.example). Development commands for the API, the dashboard and the eval suite are in [`CLAUDE.md`](CLAUDE.md) and [`web/README.md`](web/README.md); connecting a real mailbox is in [`n8n/README.md`](n8n/README.md).

CI runs lint, types, unit and integration tests, the full eval suite and the design gate on every pull request, always in mock mode with no secrets.

## Known limits

- **No published real-model quality numbers yet.** The live demo runs a real model and its cost is measured (about $0.0007 per demo ticket, more with a document). One real-model run was used to check the judge, but the eval numbers above are from mock mode.
- **Documents are small and few by design.** Up to 3 files, 5 MB each and 10 MB in total; PDFs of up to 3 pages and PNG or JPEG images are read, other files are attached but not read. How well the real model reads real-world documents, PDFs or scans, has not been measured.
- **Auto-approval is rare by design.** Any sentence the allow-list does not recognise holds the ticket for a person.
- **Browser tests run locally only**, in Chromium.
- **No Content-Security-Policy yet**; the other security headers are set.
- **Single instance.** In-memory rate limits, one shared operator password, sessions that cannot be revoked early, one VM with no failover. A ticket stuck in `processing` after a hard kill is reset by hand ([intake runbook](docs/runbooks/intake.md)), and LangGraph checkpoints are never pruned.

## Further reading

- [docs/architecture.md](docs/architecture.md): services, one email end to end, state machines
- [docs/adr/](docs/adr/): decisions and the alternatives considered
- [docs/runbooks/](docs/runbooks/): intake and outbox, the public demo, deployment
