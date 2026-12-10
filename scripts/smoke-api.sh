#!/usr/bin/env bash
set -euo pipefail

# Read-only post-deployment smoke test for the Phenol API.
#
# It proves that the clinical workflow routes are registered and guarded, that
# the web origin is allowed by CORS, and that rate-limit headers are present.
# It sends about ten unauthenticated requests and writes nothing, so it fits
# comfortably inside the 100 requests per minute limit. Do not run it in a loop.
#
#   API_URL=https://phenol-api.onrender.com \
#   WEB_URL=https://grove-phenol.pages.dev \
#   bash scripts/smoke-api.sh
#
# A 404 on a workflow route means ENABLE_WORKFLOW_ROUTES is not enabled on the
# deployed service, which is the expected fail-closed state before exposure.

api_url="${API_URL:?Set API_URL to the deployed API base URL}"
web_url="${WEB_URL:?Set WEB_URL to the deployed web origin}"
timeout="${SMOKE_TIMEOUT_SECONDS:-120}"

tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/phenol-smoke.XXXXXX")"
trap 'rm -rf "$tmp_dir"' EXIT

failures=0

pass() {
  printf '  ok   %s\n' "$1"
}

fail() {
  printf '  FAIL %s\n' "$1" >&2
  failures=$((failures + 1))
}

header_value() {
  awk -F': ' -v name="$1" \
    'tolower($1) == tolower(name) { print $2 }' \
    "$tmp_dir/headers" | tr -d '\r' | head -n 1
}

# call METHOD PATH [curl args...]
# Leaves the response headers and body in the temp files and prints the status.
call() {
  local method="$1"
  local path="$2"
  shift 2

  curl --silent --show-error --max-time "$timeout" \
    --request "$method" \
    --dump-header "$tmp_dir/headers" \
    --output "$tmp_dir/body" \
    --write-out '%{http_code}' \
    "$@" "${api_url%/}${path}" || true
}

printf 'Phenol API smoke test\n'
printf '  API: %s\n' "${api_url%/}"
printf '  Web: %s\n\n' "${web_url%/}"

status="$(call GET /health/live)"
if [ "$status" = "200" ] && grep -q '"status":"alive"' "$tmp_dir/body"; then
  pass 'GET /health/live returns 200 with status alive'
else
  fail "GET /health/live expected 200 with status alive, got $status"
fi

# Proves that a 404 in this script means what it says. If this fails, the 404
# checks below are not distinguishing registered routes from missing ones.
status="$(call GET /smoke-test-missing-route)"
if [ "$status" = "404" ]; then
  pass 'GET /smoke-test-missing-route returns 404 as expected'
else
  fail "GET /smoke-test-missing-route expected 404, got $status"
fi

workflow_routes=(
  users
  medications
  consumables
  inventory
  patients
  process-templates
  checklists
)

for route in "${workflow_routes[@]}"; do
  status="$(call GET "/${route}")"
  case "$status" in
    401)
      pass "GET /${route} returns 401, so the route is registered and guarded"
      ;;
    404)
      fail "GET /${route} returns 404, so ENABLE_WORKFLOW_ROUTES is not enabled on this service"
      ;;
    *)
      fail "GET /${route} expected 401 for an unauthenticated request, got $status"
      ;;
  esac
done

status="$(call GET /medications)"
limit_header="$(header_value 'RateLimit-Limit')"
if [ -n "$limit_header" ]; then
  pass "GET /medications returns RateLimit-Limit: ${limit_header}"
else
  fail 'GET /medications is missing the RateLimit-Limit header'
fi

status="$(call OPTIONS /medications \
  --header "Origin: ${web_url%/}" \
  --header 'Access-Control-Request-Method: GET')"
allowed_origin="$(header_value 'Access-Control-Allow-Origin')"
if [ "$allowed_origin" = "${web_url%/}" ]; then
  pass "CORS preflight allows ${web_url%/}"
else
  fail "CORS preflight expected origin ${web_url%/}, got '${allowed_origin}' (status $status)"
fi

if [ "$failures" -ne 0 ]; then
  printf '\n%d check(s) failed\n' "$failures" >&2
  exit 1
fi

printf '\nAll checks passed\n'
