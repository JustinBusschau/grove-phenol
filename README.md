# Phenol

Web-based MVP for medication management and infusion process checklists.

Phenol is a clinical-safety application for healthcare teams. It keeps medication information, reusable versioned process templates, patient-linked checklist runs, copied run steps and audit events in one explicit workflow. Patients are identified by server-generated opaque `PT-...` references plus the single signed-off display-label exception described below.

## Architecture

- **Web**: Next.js App Router with TypeScript in `apps/web`, deployed as a static export to Cloudflare Pages.
- **API**: NestJS 10 with TypeScript in `apps/api`, running as a Docker web service on Render Free.
- **Database**: PostgreSQL via Prisma 5, using Neon Free for the managed deployment and Docker Compose locally.
- **Workspace**: pnpm monorepo with shared config in `packages/config` and shared types in `packages/types`.
- **CI/CD**: GitHub Actions gates lint, typecheck, coverage tests and build before deployment. The required status check is `CI Required Checks`.
- **Auth**: JWT/Passport with seeded `ADMIN` and `CLINICIAN` roles.
- **Workflow exposure**: users, medications, consumables, inventory, patients, process templates and checklist runs are registered locally and in production. Production exposure is fail-closed behind `ENABLE_WORKFLOW_ROUTES`, which the Render blueprint sets to `true` from 2026-12-10 for internal MVP testing.

## Quick start

Prerequisites: Node.js 24+, pnpm 8+ and Docker with Compose.

```bash
cp .env.example .env
bash scripts/setup.sh
docker compose -f docker-compose.dev.yml up -d
```

`scripts/setup.sh` installs dependencies, builds shared packages, creates or rotates a local `JWT_SECRET`, starts PostgreSQL, runs migrations and seeds development data. It changes `node_modules` and the lockfile, so review those changes before committing.

The API uses `JWT_SECRET`; there is no `JWT_TOKEN` variable. If you see a placeholder-secret error, rerun `bash scripts/setup.sh` to rotate it, then recreate the API container with `docker compose -f docker-compose.dev.yml up -d --force-recreate api`.

Local endpoints:

- Web: `http://localhost:23000`
- API health: `http://localhost:23001/health/live`
- Swagger: `http://localhost:23001/api/docs`
- PostgreSQL: `localhost:25432`

Never commit `.env`, real credentials, backup files or patient-identifying values. Use `.env.example` as the template.

## Common commands

```bash
pnpm typecheck                                    # typecheck API and web
pnpm test                                         # all unit tests
pnpm build                                        # build web and API
pnpm --filter @phenol/api test -- src/auth/auth.service.spec.ts
pnpm --filter @phenol/web test -- tests/components/LoginForm.test.tsx
pnpm --filter @phenol/api exec eslint "{src,apps,libs,test}/**/*.ts"
pnpm --filter @phenol/web exec next lint
bash scripts/backup-restore-drill.sh              # safe local dump/restore rehearsal
```

Ask before running dependency installs or upgrades, database resets, deploy scripts or any Git-writing command. Git actions are handled by a human.

## Current deployment status

- Static web is live at `https://grove-phenol.pages.dev`.
- API health and auth are live at `https://phenol-api.onrender.com`.
- Workflow routes (`/users`, `/medications`, `/patients`, `/process-templates` and `/checklists`) are registered in production because the Render blueprint sets `ENABLE_WORKFLOW_ROUTES=true` for internal MVP testing.
- Render Free sleeps after 15 idle minutes. Select **Start work session** under the login form before work. It wakes the API and Neon and starts a shared 90-minute window with five-minute heartbeats. For a manual operational check, run `API_URL=https://phenol-api.onrender.com bash scripts/warm-api.sh`.
- The managed Neon backup/restore rehearsal is still a human-owned gate before exposure.

## Documentation

- [Deployment, CI gates and warm-up](docs/DEPLOYMENT.md)
- [Backup and restore runbook](docs/BACKUP_RESTORE.md)
- [Free hosting decision](docs/FREE_HOSTING_DECISION.md)
- [On-demand availability](docs/ON_DEMAND_AVAILABILITY.md)
- [Repository conventions and gotchas](AGENTS.md)
- [API conventions](apps/api/AGENTS.md)
- [Web conventions](apps/web/AGENTS.md)

## Clinical safety rules

- Patient references are server-generated as `PT-[A-Z0-9-]{6,29}` with a total length of at most 32; clients never supply them.
- `Patient.displayLabel` is the one signed-off PII exception: `{PreferredName}{SurnameInitial}`, for example `JustinB`. It exists to make in-home patient selection usable. Never add DOB, NHS number, hospital number, MRN, full surname or free-text patient notes without explicit clinical sign-off.
- A generic process template belongs to a process type, not a patient. A checklist run is one use of a template for one active patient and stores the template version plus copied steps.
- Audit IP addresses come only from Express `req.ip` with an explicit `TRUST_PROXY_HOPS` setting; never trust client-supplied `X-Forwarded-For` or `CF-Connecting-IP`.
- Clinical state changes are explicit and recorded as audit events in the same transaction.
- Rate limiting is in-memory and valid for one API process; use a shared store before multi-instance clinical hosting.
