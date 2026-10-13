#!/usr/bin/env bash
set -euo pipefail

if [[ ! -f package-lock.json ]]; then
  echo "[Insideer Eye] package-lock.json is required for R10 reproducible installs." >&2
  echo "Run 'npm run lockfile:bootstrap' once from a trusted registry-connected environment, review the diff, and commit it." >&2
  exit 1
fi

node_version="$(node --version)"
npm_version="$(npm --version)"
if [[ "$node_version" != "v22.16.0" || "$npm_version" != "10.9.2" ]]; then
  echo "[Insideer Eye] Expected Node v22.16.0 + npm 10.9.2; found $node_version + $npm_version." >&2
  exit 1
fi

npm ci --no-audit --no-fund
npm run lockfile:check

if [[ ! -f .env.local ]]; then
  cp .env.example .env.local
  echo "Created .env.local from .env.example"
fi

npm run ci:source
npm run dev
