# ADR 0010: Deploying the public demo on one VM with Docker Compose and Caddy

- Status: accepted
- Date: 2026-12-12

## Context

The public demo needs a host. What the code already assumes narrows the choice:

- **The dashboard's rate limits live in memory** (ADR 0008): failed sign-ins, decisions and test emails are counted per process. They hold for one dashboard instance, not for replicas or for serverless functions that start and stop per request.
- **The API runs schedulers in its own process**: the nightly weekly report (`REPORT_HOUR_UTC`) and, in demo mode, the daily reset (`DEMO_RESET_HOUR_UTC`, ADR 0009). Its intake runner also processes tickets in the background after answering. All of these need a process that is always running, not one that sleeps when idle or is stopped after a response.
- **The API must stay private** (ADR 0007, "What the public demo still needs"): only the dashboard's server calls it. It has no body-size limit in front of its token-protected routes, and its signed routes should not be reachable by strangers.
- **Per-visitor limits need one trusted proxy hop** (ADR 0007, ADR 0008): the dashboard trusts `X-Forwarded-For` only as far as `TRUSTED_PROXY_HOPS` says, so the host must put exactly one proxy we control in front of it, and that proxy must overwrite or append the header.
- **No paid infrastructure without the owner's approval** (CLAUDE.md). The owner chose and will pay for one Azure VM (Ubuntu 24.04, 2 vCPU, 4 GiB, about $30 to $35 a month) and a real model through OpenRouter capped at $1 a day by `LLM_DAILY_BUDGET_USD`.

The repository already runs the whole stack with `docker compose` (db, api, web and n8n).

## Decision

Run the existing Compose stack on one VM, with a production override (`deploy/compose.prod.yml`) and Caddy as the only public entry point (`deploy/Caddyfile`). Runbook: [docs/runbooks/deploy.md](../runbooks/deploy.md).

- **One VM, one instance of each service.** The in-memory limits, the in-process schedulers and the background runner work as designed, with no shared store and no external cron.
- **Only Caddy is published**, on ports 80 and 443. The override removes the host port mappings of `db`, `api` and `web` (`ports: !reset []`, Docker Compose 2.24.4 or later), so they are reachable only on the Compose network. This matters because Docker's published ports bypass ufw; leaving them unpublished is what keeps them private, not the firewall.
- **Caddy proxies only the dashboard** (`web:3000`). No route reaches the API.
- **Caddy for TLS and the trusted hop.** It gets and renews a Let's Encrypt certificate for the VM's Azure DNS name on its own, redirects HTTP to HTTPS and compresses responses. With no `trusted_proxies` configured, it drops whatever `X-Forwarded-For` a client sends and sets it to the address it saw (checked locally against the pinned image with a test upstream, not yet on the VM: a request sent with `X-Forwarded-For: 6.6.6.6, 7.7.7.7` reached the upstream with only the client's own address). The dashboard runs with `TRUSTED_PROXY_HOPS=1` and so reads the real client address. It also sets `X-Forwarded-Proto: https`, which makes the session cookie `Secure`, and passes `Host` through, so Next's Server Action Origin check matches the public name.
- **Headers.** Caddy adds `Strict-Transport-Security` (one year, no `includeSubDomains`, no preload: the name is under a shared cloud domain) and `Cross-Origin-Opener-Policy` if the app has not set it, and removes `Server` and `Via`. It does not repeat the headers Next.js already sets (`web/next.config.ts`). HTTP/3 is off, because UDP 443 is not opened.
- **The demo configuration is fixed by the override, not left to `.env`:** `DEMO_MODE=true` for the API and the dashboard (so the two cannot disagree), `APP_ENV=production` (no API docs) and `TRUSTED_PROXY_HOPS=1` (it describes this topology). The real-model settings default to the agreed values (`LLM_MOCK=false`, `DEMO_RESET_ALLOW_REAL_LLM=true`, `LLM_DAILY_BUDGET_USD=1.00`) and can be overridden in `.env`, so the same files can run the demo in mock mode with no key.
- **n8n does not run** (it is in a Compose profile). In demo mode nothing is emailed (ADR 0009); visitors use the test form, and the demo tickets come from the seed. Not running it also removes the one uncapped entry point, `WEBHOOK_SECRET` (ADR 0009).
- **Secrets are made on the server.** `deploy/make-env.sh`, run by the owner in their own SSH session, generates every secret with `openssl rand -hex 32`, reads the OpenRouter key without echoing it, writes `.env` with mode 600 and prints nothing secret. No secret passes through a chat, CI or the repository.
- **Bounded logs.** Every service uses the `json-file` driver with rotation (5 files of 10 MB), because Docker's default never rotates.

Caddy (`caddy:2.11.9-alpine`, the official image, pinned) is a new component. This ADR is the recorded reason CLAUDE.md asks for.

## Alternatives considered

- **Vercel for the dashboard, Render or Railway for the API, Neon for Postgres.** Free or cheap tiers and no server to patch. Rejected: Vercel runs the dashboard as serverless functions, so the in-memory rate limits would reset per instance and stop limiting anything; the API would have to be public on the internet for Vercel to reach it (ADR 0007 wants it private); free web services on Render sleep when idle, which stops the schedulers and the background runner; and three providers mean three accounts, three sets of secrets and cross-provider networking for a portfolio demo. Moving the limits to a shared store (Redis) would add another service and dependency.
- **Azure Container Apps.** Managed containers with internal ingress for the API and built-in TLS. Rejected for now: scale-to-zero stops the schedulers unless the minimum replica count is 1, which removes most of the cost advantage; its ingress puts Envoy in front, so the number of trusted hops and the `X-Forwarded-For` format have to be worked out for that platform; and it needs a managed Postgres with pgvector or a volume-backed database container, which is more to configure and pay for than one VM.
- **Oracle Cloud free tier (Ampere A1).** Free and generous. Rejected: capacity in popular regions is often unavailable, idle free instances can be reclaimed, and the images would have to be built for ARM64, which the project's CI never tests. The owner chose Azure.
- **nginx instead of Caddy.** Well known, and the web README already shows its `X-Forwarded-For` line. Rejected: certificates would need certbot and a renewal timer next to it, and the configuration for TLS, redirects and headers is longer. Caddy does all of that in a file of about fifty lines, most of them comments.
- **Kubernetes (AKS, k3s).** Far more moving parts than four containers on one machine need.

## Consequences

- One machine is a single point of failure: a VM reboot or an Azure maintenance event takes the demo down until Docker restarts the containers (`restart: unless-stopped`, and the Docker service starts on boot). For a demo this is acceptable; there is no uptime promise.
- The owner runs the server: OS updates (Ubuntu's unattended upgrades are on by default), Docker updates, backups (`pg_dump`, in the runbook) and watching disk space. The runbook covers the routine.
- Updating is `git pull` and `docker compose up -d --build` on the server; the images are built there, so a build needs some memory (the runbook adds 2 GiB of swap on the 4 GiB VM). There is no registry and no CI deployment.
- Scaling out would need a shared store for the dashboard's rate limits (ADR 0008) and a load balancer that sets the hop count again; the API's schedulers already take Postgres advisory locks, so several API instances would be safe.
- If a CDN or another proxy is ever put in front of Caddy, `TRUSTED_PROXY_HOPS` and Caddy's `trusted_proxies` must change together, or the dashboard will read the wrong address.
- CI checks the deployment files without starting anything: the override renders, the Caddyfile validates with the pinned image, and `deploy/make-env.sh` passes `bash -n` and shellcheck.
- The committed eval numbers are from mock mode. The first real-model run on the demo is also the first time the agent meets a real model in this project; the runbook says what to check, and the deterministic policy gate still holds every money-related reply for a person whatever the model says. Outcome (2026-12-12): deployed on a `B2als_v2` in West US 2, on Azure's free trial credit; the ten demo tickets processed with the real model at about $0.0007 each, refunds and the prompt-injection case held for approval.
