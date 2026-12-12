# Runbook: deploying the public demo on one VM

From a fresh Azure VM to a running public demo with a real model, and how to run it afterwards. Why it is built this way: [ADR 0010](../adr/0010-single-vm-deployment.md). The demo's safeguards (no email, daily reset, daily LLM budget): [demo runbook](demo.md) and [ADR 0009](../adr/0009-public-demo-safeguards.md).

Status: run on 2026-12-12; the demo is live at https://support-copilot-demo.westus2.cloudapp.azure.com.

## What you end up with

- One Ubuntu 24.04 VM (x86_64, 2 vCPU, 4 GiB, for example Azure `B2als_v2`, the size the demo uses, or `B2s`) with the public name `support-copilot-demo.westus2.cloudapp.azure.com`.
- Docker Compose running `db`, `api`, `web` and `caddy` from this repository, with `deploy/compose.prod.yml` on top of `docker-compose.yml`. n8n does not run.
- Caddy on ports 80 and 443 with an automatic Let's Encrypt certificate, proxying to the dashboard only. The API and the database have no published port.
- The demo with a real model through OpenRouter: `LLM_MOCK=false`, `DEMO_MODE=true`, `DEMO_RESET_ALLOW_REAL_LLM=true`, `LLM_DAILY_BUDGET_USD=1.00`, `TRUSTED_PROXY_HOPS=1`.

Every command below runs on the VM, in your own SSH session, unless it says "from your computer". Secrets are created on the VM by `deploy/make-env.sh` and never leave it: do not paste them into a chat, an issue or a commit.

## 1. The VM in the Azure portal

1. Create a resource group for the demo only (for example `support-copilot-demo-rg` in West US 2), so teardown is one deletion.
2. Create the VM in it: image Ubuntu Server 24.04 LTS x64, size `B2als_v2` (2 vCPU, 4 GiB; `B2s` works too, but was not offered in the region for a new account). If no B size is offered, set "Availability options" to "No infrastructure redundancy required" and "Security type" to "Standard". SSH public key authentication, a Standard SSD OS disk of 30 GiB or more. Under "Inbound port rules" allow SSH (22), HTTP (80) and HTTPS (443). This creates a network security group (NSG) with those rules.
3. Give the public IP its DNS name: open the VM's public IP address resource, "Configuration", set "DNS name label" to `support-copilot-demo` and save. The full name becomes `support-copilot-demo.westus2.cloudapp.azure.com`. Check that the IP assignment is static (Standard SKU IPs are).
4. Lock SSH to your own address (section 13) now or right after the first login.

From your computer, check that the name resolves to the VM's IP, then log in:

```bash
nslookup support-copilot-demo.westus2.cloudapp.azure.com
ssh azureuser@support-copilot-demo.westus2.cloudapp.azure.com
```

## 2. System basics: updates and swap

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo reboot   # only if the upgrade asks for it (/var/run/reboot-required exists)
```

Ubuntu's unattended security upgrades are on by default; leave them on.

Building the two images on a 4 GiB machine can run out of memory. Add 2 GiB of swap once:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

## 3. Docker Engine and the Compose plugin

From Docker's official apt repository (Ubuntu's own `docker.io` package is older and has no Compose v2 plugin):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

Let your user run Docker without `sudo` (membership of the `docker` group is equivalent to root on this machine), then log out and back in:

```bash
sudo usermod -aG docker "$USER"
exit
```

After logging in again:

```bash
docker version
docker compose version   # must be v2.24.4 or later (deploy/compose.prod.yml uses !reset)
docker run --rm hello-world
```

## 4. Firewall

The Azure NSG (step 1) is the outer firewall. ufw on the VM is a second layer:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

Docker's published ports bypass ufw (Docker writes its own iptables rules ahead of ufw's). That is why the production override publishes nothing except Caddy's 80 and 443: the database, the API and the dashboard are not reachable from outside because they have no published port, not because of ufw. Never add a `ports:` entry to `db`, `api` or `web` on this server.

## 5. The code and the configuration

```bash
git clone https://github.com/Valentin2333/support-copilot.git ~/support-copilot
cd ~/support-copilot
bash deploy/make-env.sh
```

`make-env.sh` asks for:

- the public host name (Enter accepts `support-copilot-demo.westus2.cloudapp.azure.com`);
- your OpenRouter API key, without showing it. Create a key just for this demo in OpenRouter and, if your account allows it, give the key its own credit limit as a second cap next to `LLM_DAILY_BUDGET_USD`. The account also needs purchased credits: a key limit is only a cap, not money (see section 6);
- the dashboard password, without showing it, or Enter to generate a readable one. In demo mode the sign-in page shows this password to everyone, so it is an access gate that keeps bots out, not a secret.

It generates `POSTGRES_PASSWORD`, `WEBHOOK_SECRET`, `OUTBOX_SECRET`, `DASHBOARD_API_TOKEN`, `TEST_FORM_SECRET` and `SESSION_SECRET` with `openssl rand -hex 32` (64 characters each, all different), writes the demo settings and `SITE_ADDRESS`, and writes `.env` with mode 600. It prints no secret and refuses to run if `.env` already exists.

It also writes `COMPOSE_FILE=docker-compose.yml:deploy/compose.prod.yml`, so in `~/support-copilot` a plain `docker compose ...` always includes the production override. Without it, `docker compose up` would start the local stack: n8n running, ports on 127.0.0.1, and demo mode off. Run every `docker compose` command from `~/support-copilot`. The explicit form also works: `docker compose -f docker-compose.yml -f deploy/compose.prod.yml ...`.

Keep a copy of `.env` somewhere safe that is not this VM, such as a password manager entry. `POSTGRES_PASSWORD` is set in the database when its volume is first created; a new `.env` with a different one would not change it.

Optional settings (defaults in `api/app/config.py`, documented in `.env.example`) can be added to `.env` by hand, for example `LLM_MODEL`, `EMBEDDING_MODEL`, `LLM_FALLBACK_MODEL` or `TEST_FORM_MAX_PER_HOUR`.

## 6. Check the model before the first start

The API's entrypoint embeds the seed policies with the real embedding model before the API starts (`app.rag.ingest`). If OpenRouter refuses the key or the model, the API restarts in a loop and the dashboard never starts. Check both models first with one tiny call each (a fraction of a cent, outside the daily budget):

```bash
docker compose build api
docker compose run --rm --no-deps -T --entrypoint python api - <<'EOF'
import litellm
from app.config import get_settings

settings = get_settings()
key = settings.openrouter_api_key.get_secret_value()
embedding = litellm.embedding(
    model=settings.embedding_model, input=["refund policy"], api_key=key, timeout=30
)
print("embedding ok:", settings.embedding_model, "dimensions:", len(embedding.data[0].get("embedding")))
chat = litellm.completion(
    model=settings.llm_model,
    messages=[{"role": "user", "content": "Reply with the word OK."}],
    # The agent always asks for JSON that matches a schema, so check that the model accepts it.
    response_format={
        "type": "json_schema",
        "json_schema": {
            "name": "check",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {"word": {"type": "string"}},
                "required": ["word"],
                "additionalProperties": False,
            },
        },
    },
    max_tokens=3000,  # the agent's largest cap (draft_reply, app/llm/chat.py)
    api_key=key,
    timeout=30,
)
print("chat ok:", settings.llm_model, "->", (chat.choices[0].message.content or "").strip()[:20])
EOF
```

The chat call sets the same output cap as the agent's largest call (`max_tokens` 3000), so OpenRouter reserves the same output cost against your balance as a real draft does (a real draft's longer prompt adds a little). With no purchased credits it fails with "This request's maximum cost exceeds your available credits"; buy credits and run it again. You pay only for what is generated, a fraction of a cent.

Both lines must say `ok`, and the chat line should show a small JSON object (the model accepted the structured-output format the agent uses). If the embedding call fails, OpenRouter may not serve that embedding model for your account: pick one it lists and set `EMBEDDING_MODEL` in `.env` (any dimension works; the vector column is untyped). If the chat call fails with a model error, check that the model name in `LLM_MODEL` (default `openrouter/anthropic/claude-haiku-5.5`) exists on OpenRouter; without a key you can list the names with `curl -s https://openrouter.ai/api/v1/models | grep -o '"id":"anthropic/[^"]*"'`.

## 7. Start

```bash
docker compose up -d --build
docker compose ps
```

The first build takes several minutes. `db`, `api` and `web` become `healthy`; `caddy` is `running`. Caddy asks Let's Encrypt for a certificate as soon as it starts; this needs the DNS name from step 1 and ports 80 and 443 open in the NSG.

The daily reset seeds the demo tickets only at `DEMO_RESET_HOUR_UTC` (03:00 UTC), never at start-up. Seed them now (ten tickets with the real model, counted against the daily budget):

```bash
docker compose exec api python -m app.tickets.seed_demo --allow-real-llm
```

## 8. Check that it works

From the VM:

```bash
docker compose ps
docker compose exec api python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health/ready').read().decode())"
docker compose logs --tail=50 caddy | grep -iE "certificate obtained|error"
sudo ss -ltnp | grep -E ':(22|80|443|3000|5432|5433|8000|5678) '   # only 22, 80 and 443
```

From your computer:

```bash
curl -sI http://support-copilot-demo.westus2.cloudapp.azure.com/ | head -3          # 308 to https://
curl -sI https://support-copilot-demo.westus2.cloudapp.azure.com/sign-in | head -12 # 200, strict-transport-security
curl -s -m 5 http://support-copilot-demo.westus2.cloudapp.azure.com:8000/health || echo "API not reachable: good"
```

In a browser, at `https://support-copilot-demo.westus2.cloudapp.azure.com`:

1. **Sign-in.** The page shows the demo notice with the password. That proves the dashboard and the API both run in demo mode: the password appears only when the API confirms it (ADR 0009). Sign in with any display name.
2. **Demo banner.** It says replies are never emailed and when the data resets. A warning that demo mode is not confirmed means the API is not in demo mode: stop and check the API's environment.
3. **Inbox.** The ten demo tickets are there, processed.
4. **A real-model draft.** On "Test email", send a short customer email (for example a late order with one of the demo order numbers). Within a minute the ticket has a classification and a draft that cites policy chunks. A refund or discount request must wait for approval in the money dialog.
5. **Spend.** The Stats page shows today's spend against the $1.00 budget. The same numbers from the API:

   ```bash
   docker compose exec web node -e "fetch(process.env.DASHBOARD_API_URL + '/dashboard/config', {headers: {Authorization: 'Bearer ' + process.env.DASHBOARD_API_TOKEN}}).then(r => r.text()).then(console.log)"
   ```

   Look for `"demo_mode":true`, `"llm_mock":false` and `llm_budget` (`daily_budget_usd` 1.0, `spent_today_usd` under a cent after the seed, `reached` false).

And which calls were made, with their cost (`cost_source` `provider` means OpenRouter reported it; a null cost is counted at $0.01 by the budget):

```bash
docker compose exec db psql -U copilot copilot -c "SELECT purpose, model_requested, status, cost_usd, cost_source, latency_ms FROM llm_calls WHERE NOT is_mock ORDER BY created_at DESC LIMIT 20;"
```

## 9. Running with a real model

- **What is and is not measured.** The demo has run against a live model since 2026-12-12, and its cost per ticket was measured (about $0.0007 per seeded demo ticket). Every committed eval and classifier number is still from mock mode (`evals/README.md`, README "Known limits"): how well the real model classifies, retrieves and drafts has not been measured with an eval run.
- **What still holds regardless.** Money-related replies (refunds, discounts) are held for a person by the deterministic policy gate in application code, not by the model's classification or confidence. Ticket text cannot change the agent's instructions or approve a refund. In demo mode nothing is emailed. Spend stops at the daily budget.
- **Watch the first day.** Read a few drafts, check `llm_calls` for errors (`status`, `error_type`) and for unpriced calls (`cost_usd` null), and note what each ticket costs. If something looks wrong, switch the demo to mock mode (section 10) while you look into it.
- **A real-model eval run** is a separate, deliberate step (`evals/README.md`, `--allow-real-llm`), run from a development machine, not this server.

## 10. Daily operations

All from `~/support-copilot`.

**Logs.**

```bash
docker compose logs -f --tail=100 api web caddy
docker compose logs api | grep -iE "demo reset|budget|error"
```

Each container keeps at most 5 log files of 10 MB (`deploy/compose.prod.yml`). Caddy writes no access log by default; to debug a proxy problem, add a `log` line inside the site block of `deploy/Caddyfile` and `docker compose up -d caddy`, and remove it afterwards (it records visitors' IP addresses).

**The daily budget is reached.** New tickets fail with "daily LLM budget reached", and the dashboard says so. This is the cap working. It resets at 00:00 UTC; then reprocess the failed tickets from the dashboard or with `docker compose exec api python -m app.tickets.process_pending --include-failed --allow-real-llm`. If the spend was unexpected, follow "When the daily LLM budget is reached" in the [demo runbook](demo.md) first. To change the budget, set `LLM_DAILY_BUDGET_USD` in `.env` and `docker compose up -d api`.

**Reset the demo by hand** (deletes every ticket and seeds the ten demo tickets with the real model):

```bash
docker compose exec api python -m app.demo.reset --allow-real-llm
```

**Mock mode for a while** (no key used, no spend): set `LLM_MOCK=true` in `.env` and `docker compose up -d api`. The API's start-up ingest embeds the policies with the mock model (vectors are stored per model, so the real ones stay). Optionally reset the demo so every ticket is a mock-mode one: `docker compose exec api python -m app.demo.reset`. Switch back the same way with `LLM_MOCK=false`, and `--allow-real-llm` on the reset.

**Restart or reboot.** `docker compose restart api web` restarts the app. After a VM reboot the containers come back on their own (`restart: unless-stopped`); check with `docker compose ps`. A restart does not reset the demo data.

**Disk space.** `df -h /` and `docker system df`. After updates, `docker image prune -f` removes old images.

## 11. Updating to a new `main`

1. Back up the database (section 12).
2. Note the running commit, so you can return to it: `git rev-parse --short HEAD`.
3. Update and rebuild:

   ```bash
   git fetch origin
   git log --oneline HEAD..origin/main   # what is coming
   git pull --ff-only
   docker compose up -d --build
   docker compose ps
   docker image prune -f
   ```

The API applies new migrations when it starts. To upgrade Caddy, change its pinned tag in `deploy/compose.prod.yml` through a pull request, like any other change.

**Rollback.** Check out the previous commit and rebuild:

```bash
git checkout <previous-commit>
docker compose up -d --build
```

If the new version added a migration (a new file in `api/migrations/`), the old code may not work with the migrated database: restore the backup taken in step 1 (section 12) after the rollback. Go back to `main` with `git checkout main` once the problem is fixed there.

## 12. Backups

The demo's data is disposable (it resets every day), so backups matter mostly before updates. The call log (`llm_calls`) is what the budget counts.

```bash
mkdir -p ~/backups
docker compose exec -T db pg_dump -U copilot -d copilot -Fc > ~/backups/copilot-$(date -u +%Y%m%dT%H%MZ).dump
ls -lh ~/backups
```

Copy one to your computer if you want it off the VM (from your computer): `scp azureuser@support-copilot-demo.westus2.cloudapp.azure.com:backups/<file>.dump .`. Backups hold the demo tickets that visitors typed; delete old ones.

Restore (stops the app while it runs):

```bash
docker compose stop api web
docker compose exec -T db pg_restore -U copilot -d copilot --clean --if-exists < ~/backups/<file>.dump
docker compose start api web
```

## 13. Lock SSH to your own IP address

In the Azure portal: the VM, "Networking" (or "Network settings"), the inbound rule for port 22 (usually named `SSH`). Change "Source" from "Any" to "My IP address" (or "IP Addresses" with your address followed by `/32`) and save. When your address changes, update the rule the same way; if you are locked out, the same page or the Azure CLI fixes it:

```bash
# from your computer, with the Azure CLI signed in
az network nsg rule update --resource-group support-copilot-demo-rg --nsg-name <nsg-name> \
  --name SSH --source-address-prefixes "$(curl -s https://api.ipify.org)/32"
```

Leave 80 and 443 open to everyone; that is the demo.

## 14. Cost

- **VM:** the demo runs on a `B2als_v2` (2 vCPU, 4 GiB) in West US 2, started on Azure's free trial credit. Pay-as-you-go, a VM of this class costs roughly $25 to $35 a month, plus a few dollars for the OS disk and the static public IP. Check the Azure pricing calculator for current prices. Stopping (deallocating) the VM stops the compute charge, but not the disk and IP, and takes the demo offline.
- **LLM:** at most about $1.00 a day by `LLM_DAILY_BUDGET_USD` (a soft cap that can go a few cents over, ADR 0009), so at most about $30 a month, and much less with little traffic. The daily demo reset with the real model spends under a cent of it (measured: $0.0072 for the ten demo tickets). A credit limit on the OpenRouter key is a second cap.
- **Everything else** (Caddy, Let's Encrypt, Docker) is free.

## 15. Teardown

1. Delete the resource group, which deletes the VM, its disk, the public IP, the DNS name and the NSG together: in the portal, the resource group, "Delete resource group"; or from your computer `az group delete --name support-copilot-demo-rg --yes`.
2. Delete or disable the demo's OpenRouter key.
3. Delete any database backups you copied off the VM.

## Troubleshooting

- **No certificate** (`docker compose logs caddy` shows ACME errors): check that the DNS name resolves to this VM's IP and that ports 80 and 443 are open in the NSG and in ufw. Caddy retries on its own, with Let's Encrypt and ZeroSSL; a certificate is kept in the `caddy-data` volume, so never delete that volume casually (Let's Encrypt limits how many certificates a name gets per week).
- **`up` says the api container is unhealthy** and `web` and `caddy` did not start: the API took longer than its start period. Read `docker compose logs api`; if it is now serving, run `docker compose up -d` again.
- **API restarting** (`docker compose ps` shows `api` restarting): `docker compose logs api`. "embedding request failed" at start-up means the key or the embedding model (section 6). A database error means the `db` service, or a `.env` whose `POSTGRES_PASSWORD` differs from the one the database volume was created with.
- **The sign-in page shows no password and the banner warns that demo mode is not confirmed:** the API does not report demo mode. Check `docker compose exec api env | grep DEMO_MODE` and that you started with the production override (`grep COMPOSE_FILE .env`).
- **Sign-in "too many attempts" for everyone at once:** that is the overall limit (30 failed sign-ins a minute) working against a burst of wrong passwords; it clears within a minute. Per-visitor limits depend on Caddy passing the real client address (`TRUSTED_PROXY_HOPS=1`, ADR 0010).
