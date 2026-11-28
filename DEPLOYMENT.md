# Production MVP deployment

This repository is being moved to a free-first deployment path. The first production slice is deliberately thin: a static Next.js export hosted on Cloudflare Pages. It proves push-driven CI/CD without implying that the clinical API, database, or workflow state machine is live.

## What is live in the first slice

- Static web pages: landing page, login form UI, and existing placeholder pages.
- CI gate on every PR to `main` and every push to `main`.
- Deployment on push to `main` after CI passes.

Not included in this slice:

- NestJS API hosting.
- PostgreSQL/Neon database.
- Authentication against a live API.
- Medication, checklist, audit, or treatment workflows.
- Any claim that the clinical MVP is operational.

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

Until the workflow changes are pushed, `main` will block merges because the required check does not yet exist on the PR.

## GitHub configuration required from a human

Add these as repository secrets, or as secrets on the `production` environment, with no values committed to the repository:

```text
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID
```

Add these as repository variables, or as variables on the `production` environment:

```text
CLOUDFLARE_PAGES_PROJECT
CLOUDFLARE_PAGES_URL
```

When a real API hostname exists, add this as a repository variable, not only as a `production` environment variable:

```text
NEXT_PUBLIC_API_URL
```

Notes:

- `CLOUDFLARE_PAGES_PROJECT` is the existing Cloudflare Pages project name.
- `CLOUDFLARE_PAGES_URL` is used only for the post-deploy `curl` check. It may include `https://` or be a bare hostname.
- `NEXT_PUBLIC_API_URL` is baked into the static export by the `ci` job, which does not use the `production` environment. An environment-only value is not visible there. Until a repository-level value is set, CI uses `https://api.example.invalid` so the public build never contains `http://localhost:23001`.
- If Cloudflare secrets/variables are absent, deployment is skipped and CI still passes. To prove end-to-end deployment they must be configured.

The Cloudflare API token needs Cloudflare Pages edit access for the account. Create it in Cloudflare, not in this repository.

## Deployment flow

On push to `main`, or on a manual run of `CI Required Checks` from `main`:

1. `CI Required Checks` runs.
2. The workflow uploads `apps/web/out` as `web-static`.
3. `Deploy Web to Cloudflare Pages` downloads that artifact.
4. Wrangler deploys it to the configured project.
5. The workflow checks `CLOUDFLARE_PAGES_URL` if configured.

The old duplicated deploy workflow and the Terraform auto-apply workflow were removed from the pending change set. Terraform auto-apply on `main` would risk creating paid AWS resources and contradicts the free-first decision.

## Before deploying an API or database

Do not expose the NestJS API until these are addressed:

- Seed passwords are development-only placeholders and must not be used in production.
- Default JWT secret fallbacks in code must be removed or replaced with validated configuration.
- Prisma migrations are ignored by `.gitignore`; the deploy path needs a deliberate migration strategy.
- Audit events currently store a placeholder IP address and user agent.
- The static web build has no live API or database to call yet.

When usage justifies it, the intended next paid step is Neon Postgres plus a small Render API instance. Static hosting on Cloudflare Pages remains free well beyond the first user cohort.

## Human actions left

1. Commit the working-tree changes and open a PR; no Git-writing commands have been run by the agent.
2. Confirm `CI Required Checks` passes on the PR.
3. Merge the PR; strict up-to-date and conversation-resolution rules apply.
4. Add the Cloudflare secrets/variables above if they are not already present. Set `NEXT_PUBLIC_API_URL` at repository level once a real API hostname exists.
5. Confirm the push to `main` deploys and that the public URL responds.

## Known repository conflicts

`.windsurfrules` still describes a self-hosted EC2/Terraform model and says to avoid managed deployment services. This deployment plan follows the later explicit request to prioritise free managed hosting for as long as possible. That rule file should be updated by a human to avoid future ambiguity.
