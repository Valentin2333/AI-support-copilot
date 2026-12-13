#!/usr/bin/env bash

set -euo pipefail
shopt -s inherit_errexit
export LC_ALL=C

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${ENV_FILE:-$repo_root/.env}"
default_site="support-copilot-demo.westus2.cloudapp.azure.com"

die() {
  printf 'make-env: %s\n' "$*" >&2
  exit 1
}

random_secret() {
  openssl rand -hex 32
}

ask_site_address() {
  local site=""
  read -r -p "Public host name [$default_site]: " site || true
  site="${site:-$default_site}"
  [[ "$site" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$ ]] ||
    die "the host name may contain only letters, digits, dots and hyphens; nothing written"
  printf '%s' "$site"
}

ask_openrouter_key() {
  local key=""
  read -r -s -p "OpenRouter API key (input hidden): " key || true
  printf '\n' >&2
  [[ -n "$key" ]] || die "an OpenRouter API key is required for the real-model demo; nothing written"
  [[ "$key" =~ ^[A-Za-z0-9_-]{20,200}$ ]] ||
    die "that does not look like an OpenRouter key (letters, digits, - and _ only); nothing written"
  printf '%s' "$key"
}

ask_dashboard_password() {
  local password="" again=""
  read -r -s -p "Dashboard password, 12+ characters (Enter to generate one): " password || true
  printf '\n' >&2
  if [[ -z "$password" ]]; then
    printf 'demo-%s' "$(openssl rand -hex 6)"
    return
  fi
  ((${#password} >= 12 && ${#password} <= 128)) ||
    die "the dashboard password needs 12 to 128 characters; nothing written"
  [[ "$password" =~ ^[[:print:]]+$ && "$password" != *"'"* ]] ||
    die "use printable ASCII characters without a single quote (') in the password; nothing written"
  read -r -s -p "Type the dashboard password again: " again || true
  printf '\n' >&2
  [[ "$password" == "$again" ]] || die "the two passwords differ; nothing written"
  printf '%s' "$password"
}

main() {
  [[ "$EUID" -ne 0 ]] || die "run this as your normal user, not with sudo; nothing written"
  [[ -e "$env_file" || -L "$env_file" ]] &&
    die "$env_file already exists; it is never overwritten. Move it away first if you really mean to replace it (a new POSTGRES_PASSWORD does not change an existing database)."
  command -v openssl >/dev/null 2>&1 || die "openssl is required (sudo apt-get install -y openssl)"

  local site_address openrouter_key dashboard_password
  site_address="$(ask_site_address)"
  openrouter_key="$(ask_openrouter_key)"
  dashboard_password="$(ask_dashboard_password)"

  local postgres_password webhook_secret outbox_secret dashboard_api_token test_form_secret session_secret
  postgres_password="$(random_secret)"
  webhook_secret="$(random_secret)"
  outbox_secret="$(random_secret)"
  dashboard_api_token="$(random_secret)"
  test_form_secret="$(random_secret)"
  session_secret="$(random_secret)"

  local duplicates
  duplicates="$(printf '%s\n' "$postgres_password" "$webhook_secret" "$outbox_secret" \
    "$dashboard_api_token" "$test_form_secret" "$session_secret" | sort | uniq -d)"
  [[ -z "$duplicates" ]] || die "openssl returned the same value twice; nothing written"

  umask 077
  local tmp_file
  tmp_file="$(mktemp "${env_file}.XXXXXX")"
  # shellcheck disable=SC2064
  trap "rm -f '$tmp_file'" EXIT

  cat >"$tmp_file" <<EOF
# Written by deploy/make-env.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Holds secrets: never
# commit, copy or paste it anywhere. Runbook: docs/runbooks/deploy.md.

# Plain \`docker compose ...\` in the repository root uses the production override too.
COMPOSE_FILE=docker-compose.yml:deploy/compose.prod.yml

# Caddy gets a TLS certificate for this name (deploy/Caddyfile).
SITE_ADDRESS=$site_address

# The public demo with a real model (docs/runbooks/demo.md). DEMO_MODE, APP_ENV and
# TRUSTED_PROXY_HOPS are also fixed by deploy/compose.prod.yml.
APP_ENV=production
DEMO_MODE=true
TRUSTED_PROXY_HOPS=1
LLM_MOCK=false
DEMO_RESET_ALLOW_REAL_LLM=true
DEMO_RESET_HOUR_UTC=3
LLM_DAILY_BUDGET_USD=1.00
OPENROUTER_API_KEY=$openrouter_key

# Generated secrets (openssl rand -hex 32), all different.
POSTGRES_PASSWORD=$postgres_password
WEBHOOK_SECRET=$webhook_secret
OUTBOX_SECRET=$outbox_secret
DASHBOARD_API_TOKEN=$dashboard_api_token
TEST_FORM_SECRET=$test_form_secret
SESSION_SECRET=$session_secret

# Shown on the public sign-in page in demo mode: an access gate, not a secret.
DASHBOARD_PASSWORD='$dashboard_password'
EOF

  chmod 600 "$tmp_file"
  mv "$tmp_file" "$env_file"

  printf 'Wrote %s (mode 600). No secret was printed.\n' "$env_file"
  printf 'Site address: %s\n' "$site_address"
  printf 'The dashboard password is shown on the sign-in page once the stack runs in demo mode.\n'
  printf 'Next: docker compose up -d --build   (docs/runbooks/deploy.md, step 6)\n'
}

main "$@"
