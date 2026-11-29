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

- NestJS API hosting.
- PostgreSQL/Neon database.
- Authentication against a live API.
- Medication, checklist, audit, or treatment workflows.
- Any claim that the clinical MVP is operational.

The deployed static build uses `https://api.example.invalid` as the API hostname placeholder, so login is UI-only and cannot authenticate users yet.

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

The agreed starting point is Neon Free Postgres plus a Render Free Docker web service for the NestJS API. The first live API slice is limited to health, authentication and seeded roles. Medication, checklist, audit and treatment workflows remain unexposed until this slice has been verified.

Hosting constraints:

- Neon Free has no monthly fee, 1 GB storage per project, 100 CU-hours per project per month, and compute that scales to zero after five idle minutes.
- Render Free has no monthly fee and supports Dockerfile deploys, but spins down after 15 idle minutes and takes about a minute to wake. Render documents free instances as unsuitable for production applications.
- Do not describe this as a production clinical system while it uses free instances. Before a clinician pilot, move the API to a paid always-on Render instance; the database can remain on Neon Free until its limits are approached.

The pending change set addresses the blockers for this thin slice:

- Startup validates `DATABASE_URL` and `JWT_SECRET`, rejects known placeholder secrets, and requires `WEB_URL` plus a long JWT secret in production.
- JWT signing and verification share one configured secret through `JwtModule.registerAsync`; no code fallback remains.
- The seed hashes passwords, takes production bootstrap credentials from environment variables, and skips sample medications/checklist steps in production.
- `render.yaml` starts the API via `apps/api/scripts/start.sh`, which runs `prisma migrate deploy` using Neon's direct connection and then starts the API with the pooled connection; the seed runs once via `initialDeployHook`.
- In production only the health and auth modules are registered; user, medication and checklist routes stay local-only.
- `/health/ready` returns 503 on database failure without leaking raw database errors, while `/health/live` stays suitable for liveness checks.
- Production CORS allows only `WEB_URL`; the Docker build context excludes local `.env` files.

Known limitations of this slice:

- Audit events, clinical state transitions and checklist actor identity are unfinished. Those routes are not registered in production yet, so they are deferred until the workflow API is deliberately exposed.
- Render Free sleeps after 15 idle minutes and is not suitable as a production clinical host.

The static web build has no live API to call yet. Once the API hostname is available, set `NEXT_PUBLIC_API_URL` as a repository variable and redeploy the web slice so the public JavaScript contains the real hostname.

## Completed setup

1. Required CI checks, coverage thresholds, and static export are implemented and passing.
2. `main` is protected and merged branches are deleted automatically.
3. Cloudflare Pages credentials and variables are configured in the `production` environment.
4. The static MVP was deployed successfully from `main` and the public URL responds.
5. The deploy workflow supports both push events and manual runs from `main`.

## Next phase

The API/database change set is prepared but not yet live. A human must:

1. Commit and push the working-tree changes; no Git-writing commands have been run by the agent.
2. Confirm `CI Required Checks` passes on `main`.
3. Create a Neon Free Postgres database and copy **both** connection strings from the **Connect** dialog: the pooled string (host contains `-pooler`) becomes `DATABASE_URL`, and the direct string becomes `DATABASE_URL_UNPOOLED`. Both should include `sslmode=require`. Prisma migrations use the direct string; the running API uses the pooled string.
4. Create the Render Blueprint service from `render.yaml`, supplying `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `WEB_URL`, bootstrap user emails/passwords and letting Render generate `JWT_SECRET`.
5. Confirm the first deploy runs `prisma migrate deploy`, then the initial deploy hook seeds roles and both users.
6. Verify `/health/live`, `/health/ready` and `POST /auth/login` for both seeded roles from the public web origin; confirm CORS rejects other origins.
7. Set repository-level `NEXT_PUBLIC_API_URL` to the Render API hostname and redeploy the static web slice.

Do not describe the API/database as operational to testers until steps 5 to 7 pass.

## Known repository conflicts

`.windsurfrules` still describes a self-hosted EC2/Terraform model and says to avoid managed deployment services. This deployment plan follows the later explicit request to prioritise free managed hosting for as long as possible. That rule file should be updated by a human to avoid future ambiguity.
