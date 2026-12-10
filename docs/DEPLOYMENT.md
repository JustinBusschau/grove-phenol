# Production MVP deployment

This repository follows a free-first deployment path. The first production slice is deliberately thin: a static Next.js export hosted on Cloudflare Pages. It proves push-driven CI/CD without implying that the clinical API, database, or workflow state machine is live.

## What is live now

- Static web pages at `https://grove-phenol.pages.dev`: landing page, login form UI, and existing placeholder pages.
- CI gate on every PR to `main` and every push to `main`.
- Deployment to Cloudflare Pages on push to `main` after CI passes.
- Manual runs of `CI Required Checks` from `main` can also deploy, which is useful for verification.
- Post-deploy URL verification.

The first verified production deployment was GitHub Actions run `46174373278` on 2026-11-28. Both jobs succeeded, including `Deploy to Cloudflare Pages` and `Verify deployed site`.

Not live yet:

- User, medication, patient, process-template, checklist-run and audit workflow routes in production; they remain unregistered until `ENABLE_WORKFLOW_ROUTES` is explicitly enabled.
- Paid always-on API hosting; Render Free still sleeps after 15 idle minutes.
- A completed managed Neon backup/restore rehearsal.
- Any claim that the clinical MVP is operational.

The deployed static build targets the live Render API at `https://phenol-api.onrender.com`; health and authentication are live, but clinical workflow routes are not.

## Free-tier warm-up

The API and database can be asleep after 15 idle minutes. Before a planned test session, wake them with the read-only warm-up helper:

```bash
API_URL=https://phenol-api.onrender.com bash scripts/warm-api.sh
```

`GET /health/warm` makes one `SELECT 1` and returns `{ "status": "warmed", "checks": { "api": true, "database": true } }`. It is unauthenticated, rate-limited and does not write data or return connection details. The helper allows up to five minutes by default; override with `WARM_TIMEOUT_SECONDS` if needed.

For predictable sessions, schedule the helper shortly before use, for example weekday 09:25 for 09:30 treatments:

```cron
25 9 * * 1-5 API_URL=https://phenol-api.onrender.com /path/to/warm-api.sh
```

Only `/health` and `/health/live` are exempt from rate limiting. `/health/ready` and `/health/warm` are throttled because they wake Neon. Warm-up does not warm caches or static files: Cloudflare Pages serves the web app statically and the API has no cache. Callers should still allow about a minute for the first usable request after idle and retry once if needed.

## Required check

The required GitHub status check is exactly:

```text
CI Required Checks
```

It runs, in order:

1. High-confidence secret scan of tracked files.
2. Non-fixing lint for web and API.
3. TypeScript typecheck.
4. Jest tests with enforced coverage thresholds.
5. Full build, including a static web export.

Coverage thresholds are enforced directly in Jest:

- API: 90% statements, 70% branches, 90% functions, 90% lines.
- Web: 90% statements, 90% branches, 90% functions, 90% lines.

## Branch protection on `main`

Branch protection has been applied to the public repository. Verified settings:

- Pull requests required before merging.
- Required check: `CI Required Checks`.
- Branches must be up to date before merging.
- Administrators included.
- Conversation resolution required.
- Force pushes blocked.
- Branch deletion blocked.
- Required approvals: 0, so a single engineer is not blocked by self-review.
- Merged branches are deleted automatically.

Explicit deployment approval is deliberately deferred until the API/database MVP is working; see board ticket `PHENOL-122`.

## GitHub configuration

Cloudflare configuration is in place on the `production` environment. Values are not committed to the repository:

```text
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID
CLOUDFLARE_PAGES_PROJECT
CLOUDFLARE_PAGES_URL
```

Notes:

- The Cloudflare API token needs Cloudflare Pages edit access for the account. It exists only as a GitHub environment secret.
- `CLOUDFLARE_PAGES_PROJECT` is the existing Cloudflare Pages project name.
- `CLOUDFLARE_PAGES_URL` is used only for the post-deploy `curl` check. It may include `https://` or be a bare hostname.
- If Cloudflare secrets/variables are absent, deployment is skipped and CI still passes. They are present now, so deployment is active.

When a real API hostname exists, add this as a repository variable, not only as a `production` environment variable:

```text
NEXT_PUBLIC_API_URL
```

`NEXT_PUBLIC_API_URL` is baked into the static export by the `ci` job, which does not use the `production` environment. An environment-only value is not visible there. Until a repository-level value is set, CI uses `https://api.example.invalid` so the public build never contains `http://localhost:23001`. Changing the API hostname requires a new web build and deployment, not just a GitHub variable edit.

## Deployment flow

On push to `main`, or on a manual run of `CI Required Checks` from `main`:

1. `CI Required Checks` runs.
2. The workflow uploads `apps/web/out` as `web-static`.
3. `Deploy Web to Cloudflare Pages` downloads that artifact.
4. Wrangler deploys it to the configured project.
5. The workflow checks `CLOUDFLARE_PAGES_URL` if configured.

The verified run produced an artifact containing `https://api.example.invalid` and no `http://localhost:23001` reference. The old duplicated deploy workflow and the Terraform auto-apply workflow were removed. Terraform auto-apply on `main` would risk creating paid AWS resources and contradicts the free-first decision.

## Next API and database slice

The agreed starting point is Neon Free Postgres plus a Render Free Docker web service for the NestJS API. The first live API slice is limited to health, authentication and seeded roles. Medication, patient, process-template, checklist-run, audit and treatment workflows remain unexposed until this slice has been verified.

Hosting constraints:

- Neon Free has no monthly fee, 1 GB storage per project, 100 CU-hours per project per month, and compute that scales to zero after five idle minutes.
- Render Free has no monthly fee and supports Dockerfile deploys, but spins down after 15 idle minutes and takes about a minute to wake. Render documents free instances as unsuitable for production applications.
- Do not describe this as a production clinical system while it uses free instances. Cold starts are accepted for internal MVP testing; before a clinician pilot, decide whether to accept them with explicit sign-off or move the API to always-on compute. See [FREE_HOSTING_DECISION.md](FREE_HOSTING_DECISION.md).

The pending change set addresses the blockers for this thin slice:

- Startup validates `DATABASE_URL` and `JWT_SECRET`, rejects known placeholder secrets, and requires `WEB_URL` plus a long JWT secret in production.
- JWT signing and verification share one configured secret through `JwtModule.registerAsync`; no code fallback remains.
- The seed hashes passwords, takes production bootstrap credentials from environment variables, and skips sample medications, process templates, synthetic patients and checklist runs in production.
- `render.yaml` starts the API via `apps/api/scripts/start.sh`, which runs `prisma migrate deploy` using Neon's direct connection, then seeds roles and bootstrap users with `NODE_ENV=production` over the pooled connection, and finally starts the API. This is idempotent and works on Render Free, which cannot open a Shell or reliably run `initialDeployHook`.
- In production only the health and auth modules are registered unless `ENABLE_WORKFLOW_ROUTES` is explicitly enabled; user, medication, patient, process-template and checklist-run routes stay local-only by default.
- `/health/ready` returns 503 on database failure without leaking raw database errors, while `/health/live` stays suitable for liveness checks.
- Production CORS allows only `WEB_URL`; the Docker build context excludes local `.env` files.

Known limitations of this slice:

- The hardening in `main` records a sanitised user agent and an IP resolved by Express using an explicit `TRUST_PROXY_HOPS` setting, and each checklist write shares one Prisma transaction with its audit event. Client-supplied `X-Forwarded-For` and `CF-Connecting-IP` headers are not trusted directly. Write bodies use validated DTOs and Swagger documents bearer auth plus `400`/`401`/`403`/`404`/`409` responses. The web app clears local auth and redirects on `401`, and shows a permission error on `403`. These routes remain unregistered in production until deliberately exposed.
- The API also applies a fixed-window rate limiter: 100 requests per minute per client IP, with a stricter 10 login attempts per 15 minutes. Only `/health` and `/health/live` are exempt; `/health/ready` and `/health/warm` are throttled because they wake Neon. It is in-memory and per process, which is adequate for the current single Render instance but requires a shared store before multiple instances or clinical hosting. Swagger `/api/docs` stays available in development and is disabled in production unless `ENABLE_SWAGGER_IN_PRODUCTION=true` is set explicitly.
- Patient identity uses a server-generated opaque `PT-...` reference, as documented in `apps/api/AGENTS.md`. The single signed-off exception is `Patient.displayLabel` in the form `{PreferredName}{SurnameInitial}`, for example `JustinB`; it exists to make in-home patient selection usable. Checklist creation accepts database IDs for an existing patient and process template, so it never accepts a raw reference or identifying text. DOB, NHS number, hospital number, MRN, full surname and free-text patient notes remain prohibited.
- Render Free sleeps after 15 idle minutes and is not suitable as a production clinical host.

The static web build now targets the live API through the repository-level `NEXT_PUBLIC_API_URL` variable. The published `/login` and `/dashboard` chunks contain `https://phenol-api.onrender.com` and no longer contain the `http://localhost:23001` fallback.

## Controlled workflow exposure

`ENABLE_WORKFLOW_ROUTES` is fail-closed in production. Outside production, users, medications, patients, process templates and checklist runs are always registered so local development is unchanged. In production they are omitted unless the value is exactly `true` or `1`. The Render blueprint currently sets it to `false`, so workflow routes remain unregistered.

This slice only prepares the switch; it does not expose clinical workflows. Paid always-on hosting is not required to build or internally test the MVP; it is a pilot decision recorded in [FREE_HOSTING_DECISION.md](FREE_HOSTING_DECISION.md). Before enabling the flag, a human must:

1. Accept the current Render Free cold-start limitation for internal testing, or choose the hosting option for the pilot.
2. Confirm the effective proxy-hop setting on the actual service, not just in `render.yaml`.
3. Complete the managed Neon backup/restore rehearsal in [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
4. Record an explicit workflow-exposure decision and deployment approval.
5. Smoke-test 401/403 handling, invalid state transitions, audit events, rate-limit headers and the no-PII rules after exposure.

## Completed setup

1. Required CI checks, coverage thresholds, and static export are implemented and passing.
2. `main` is protected and merged branches are deleted automatically.
3. Cloudflare Pages credentials and variables are configured in the `production` environment.
4. The static MVP was deployed successfully from `main` and the public URL responds.
5. The deploy workflow supports both push events and manual runs from `main`.

## Verified API/database slice

The API/database slice is live at `https://phenol-api.onrender.com` and the static web slice at `https://grove-phenol.pages.dev` targets it.

Verified evidence:

- `GET /health/live` returns 200 with `status: alive`.
- `GET /health/ready` and `GET /health` return 200 with database connectivity confirmed.
- `POST /auth/login` succeeds for both seeded roles using the Render `BOOTSTRAP_*` credentials; Nest returns 201 by default for POST.
- Invalid credentials return 401.
- CORS returns the Pages origin for `https://grove-phenol.pages.dev` and no allow-origin header for unrelated origins, including POST preflight.
- Workflow routes remain unregistered in production, so no clinical workflow is claimed live.
- Published web chunks contain the Render hostname and no localhost fallback.

Because Render Free cannot open a Shell and the one-time `initialDeployHook` produced no seed log lines, seeding was moved into `apps/api/scripts/start.sh`. It runs idempotently at API startup with `NODE_ENV=production`.

Remaining follow-ups:

1. Record the live health, login and web-build evidence on the board tickets.
2. Keep explicit deployment approval deferred until the workflow API and paid hosting decisions are made; see `PHENOL-122`.
3. Decide the hosting stance before any clinician pilot: accept free-tier cold starts with sign-off, or use the always-on option recorded in [FREE_HOSTING_DECISION.md](FREE_HOSTING_DECISION.md).
4. Complete the managed Neon backup/restore rehearsal from [BACKUP_RESTORE.md](BACKUP_RESTORE.md); the local Docker rehearsal in `scripts/backup-restore-drill.sh` covers dump/restore mechanics without credentials.
5. Keep `ENABLE_WORKFLOW_ROUTES=false` until items 3 and 4 are done and a human explicitly approves workflow exposure.

## Abuse-case verification (PHENOL-103)

`apps/api/src/abuse-cases.spec.ts` exercises protected routes over HTTP with the real JWT and role guards and the production validation-pipe settings. It covers unauthenticated access, malformed and expired tokens, an unknown role, a clinician on admin-only archive/setup routes, invalid patient fields, unexpected identifying fields on checklist creation, an unknown negative `stock` field, an invalid state transition and a step from another checklist. All cases pass locally. No production workflow routes were exposed to run them.

Findings for clinical product-owner acceptance:

- There is no stock field or stock endpoint in this API. `stock: -5` is rejected as an unknown field, so no negative-stock mutation path exists; a future stock feature needs its own non-negative validation.
- Free-text `notes` and cancellation `reason` accept any string within their length caps. Automated PII detection for those fields is not implemented, so this needs an explicit decision before a clinician pilot.
- Rate limiting remains in-memory and per process; see the shared-store requirement above before scaling to multiple instances.

## Known repository conflicts

`.windsurfrules` still describes a self-hosted EC2/Terraform model and says to avoid managed deployment services. This deployment plan follows the later explicit request to prioritise free managed hosting for as long as possible. That rule file should be updated by a human to avoid future ambiguity.
