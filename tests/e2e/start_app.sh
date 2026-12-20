#!/bin/sh
# Builds the app against the local test stack (tests/e2e/local_stack.py)
# and serves it on this machine only.
#
#   1. start the stack in one terminal (see local_stack.py)
#   2. sh tests/e2e/start_app.sh
#   3. uv run --with playwright python tests/e2e/smoke.py
#
# TEST ONLY: uses Cloudflare's always-pass CAPTCHA test keys and the
# stack's throw-away keys. No real secret is used or needed.
set -e

STACK_DIR="${FITCOACH_STACK_DIR:-.local-stack}"
APP_PORT="${FITCOACH_APP_PORT:-3111}"
ENV_FILE="$STACK_DIR/env.json"

if [ ! -f "$ENV_FILE" ]; then
  echo "No $ENV_FILE. Start tests/e2e/local_stack.py first." >&2
  exit 1
fi

read_env() {
  python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$ENV_FILE" "$1"
}

NEXT_PUBLIC_SUPABASE_URL="$(read_env NEXT_PUBLIC_SUPABASE_URL)"
NEXT_PUBLIC_SUPABASE_ANON_KEY="$(read_env NEXT_PUBLIC_SUPABASE_ANON_KEY)"
SUPABASE_SERVICE_ROLE_KEY="$(read_env SUPABASE_SERVICE_ROLE_KEY)"
NEXT_PUBLIC_APP_URL="http://127.0.0.1:$APP_PORT"
NEXT_PUBLIC_TURNSTILE_SITE_KEY="1x00000000000000000000AA"
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
CRON_SECRET="local-test-cron-secret"
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY
export NEXT_PUBLIC_APP_URL NEXT_PUBLIC_TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY CRON_SECRET

npx next build
echo "APP_BUILD_OK"
# 127.0.0.1 only: never reachable from another machine.
exec npx next start -H 127.0.0.1 -p "$APP_PORT"
