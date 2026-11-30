#!/usr/bin/env bash
set -euo pipefail

# Wakes the Render API container and the Neon database with one read-only call.
# No credentials are needed: the endpoint is unauthenticated, rate-limited and
# performs a SELECT 1 only. Run manually before a planned session, or from cron
# shortly before a predictable one.
#
#   API_URL=https://phenol-api.onrender.com bash scripts/warm-api.sh
#
# Example weekday 09:25 cron entry:
#   25 9 * * 1-5 API_URL=https://phenol-api.onrender.com /path/to/warm-api.sh

api_url="${API_URL:?Set API_URL to the deployed API base URL}"
timeout="${WARM_TIMEOUT_SECONDS:-300}"

response=$(curl --fail --silent --show-error --max-time "$timeout" \
  "${api_url%/}/health/warm")

printf '%s\n' "$response"
