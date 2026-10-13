#!/usr/bin/env bash
set -euo pipefail
: "${TEST_DATABASE_RUNTIME_URL:?TEST_DATABASE_RUNTIME_URL is required}"
: "${TEST_DATABASE_SCHEDULER_URL:?TEST_DATABASE_SCHEDULER_URL is required}"
node tests/integration/preflight.mjs
node --test tests/integration/qualification-remediation-provider-leases.test.mjs tests/integration/qualification-provider-identity-lifecycle.test.mjs
