# KFlow helper commands.
# Run `just` to list everything, `just <recipe>` to run one.

default:
    @just --list

# ---------------------------------------------------------------------------
# API (FastAPI) — apps/api
# ---------------------------------------------------------------------------

# Create the venv and install all API dependencies. Safe to re-run any time.
api-install:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -x apps/api/.venv/bin/python ]; then
        python3 -m venv apps/api/.venv
    fi
    apps/api/.venv/bin/pip install --upgrade pip -q
    apps/api/.venv/bin/pip install -r apps/api/requirements.txt

# Run the API dev server (http://localhost:8000). First boot on a fresh
# database prints a one-time setup URL to claim the workspace Owner — see
# docs/development.md.
api:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/api
    if [ ! -x .venv/bin/uvicorn ]; then
        echo "venv not ready — run 'just api-install' once" >&2
        python3 -m venv .venv
        .venv/bin/pip install --upgrade pip -q
        .venv/bin/pip install -r requirements.txt
    fi
    # Dev defaults (override shell/.env URL/env values so local runs don't need edits).
    export KFLOW_ENV=development
    export KFLOW_PUBLIC_URL="http://localhost:3000"
    export KFLOW_API_PUBLIC_URL="http://localhost:8000"
    export KFLOW_CORS_ORIGINS="http://localhost:3000"
    export KFLOW_COOKIE_SECURE="false"
    # The notifications SSE stream holds an open connection. Without a graceful
    # shutdown timeout, `--reload` waits for that connection forever (browser
    # EventSource never closes on its own). 3s bounds the restart.
    exec .venv/bin/uvicorn kflow_api.main:app --reload --timeout-graceful-shutdown 3

# Run the API in production mode (tunnel/domain URLs). Keep secrets in .env.
api-prod:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/api
    if [ ! -x .venv/bin/uvicorn ]; then
        echo "venv not ready — run 'just api-install' once" >&2
        python3 -m venv .venv
        .venv/bin/pip install --upgrade pip -q
        .venv/bin/pip install -r requirements.txt
    fi
    export KFLOW_ENV=production
    export KFLOW_PUBLIC_URL="https://kflowf.orcn.dev"
    export KFLOW_API_PUBLIC_URL="https://kflowb.orcn.dev"
    export KFLOW_CORS_ORIGINS="https://kflowf.orcn.dev"
    export KFLOW_COOKIE_SECURE="true"
    exec .venv/bin/uvicorn kflow_api.main:app --host 0.0.0.0 --port 8000

# Run the API test suite.
api-test:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/api
    if [ ! -x .venv/bin/pytest ]; then
        echo "venv not ready — run 'just api-install' once" >&2
        python3 -m venv .venv
        .venv/bin/pip install --upgrade pip -q
        .venv/bin/pip install -r requirements.txt
    fi
    if ! .venv/bin/python -c "import kflow_email" 2>/dev/null; then
        .venv/bin/pip install -r requirements.txt -q
    fi
    exec .venv/bin/pytest

# Run the email package test suite (kflow_email).
email-test:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/api
    if [ ! -x .venv/bin/pytest ]; then
        echo "venv not ready — run 'just api-install' once" >&2
        python3 -m venv .venv
        .venv/bin/pip install --upgrade pip -q
        .venv/bin/pip install -r requirements.txt
    fi
    if ! .venv/bin/python -c "import kflow_email" 2>/dev/null; then
        .venv/bin/pip install -r requirements.txt -q
    fi
    exec .venv/bin/pytest ../../packages/email/tests

# Check the API is up.
api-health:
    curl -fsS http://localhost:8000/health

# Wipe the local SQLite database (apps/api/data — gitignored).
db-reset:
    rm -rf apps/api/data

# ---------------------------------------------------------------------------
# Dashboard (Next.js) — apps/dashboard
# ---------------------------------------------------------------------------

# Install dashboard dependencies from bun.lock.
web-install:
    cd apps/dashboard && bun install --frozen-lockfile

# Run the Next.js dev server (http://localhost:3000).
web:
    cd apps/dashboard && bun run dev

# Type-check the dashboard.
web-check:
    cd apps/dashboard && bunx tsc --noEmit

# Production build of the dashboard.
web-build:
    cd apps/dashboard && KFLOW_API_URL="${KFLOW_API_URL:-https://kflowb.orcn.dev}" bun run build

# Start the dashboard production server (run web-build first).
web-start:
    cd apps/dashboard && KFLOW_API_URL="${KFLOW_API_URL:-https://kflowb.orcn.dev}" bun run start -- -H 0.0.0.0 -p 3000

# Build + start dashboard in production mode.
web-prod:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/dashboard
    export KFLOW_API_URL="${KFLOW_API_URL:-https://kflowb.orcn.dev}"
    bun run build
    exec bun run start -- -H 0.0.0.0 -p 3000

# Everything CI runs, locally.
ci: api-test email-test web-check web-build

# ---------------------------------------------------------------------------
# Docker (infra/) — dashboard :3000, API :8000
# ---------------------------------------------------------------------------

# Build and start the local Docker Compose stack.
docker-up:
    docker compose -f infra/docker-compose.yml up --build

# Stop the stack (keeps the host SQLite directory).
docker-down:
    docker compose -f infra/docker-compose.yml down

# Follow API + dashboard logs.
docker-logs:
    docker compose -f infra/docker-compose.yml logs -f api dashboard
