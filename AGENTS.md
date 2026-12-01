# Phenol

> CLAUDE.md is a symlink to this file. Edit AGENTS.md directly; writing to CLAUDE.md may replace the symlink with a copy.

Phenol is a clinical-safety MVP web application for medication management and infusion process checklists. The frontend is a Next.js App Router app with TypeScript in `apps/web`, the backend is a NestJS/Prisma API with PostgreSQL in `apps/api`, and shared TypeScript config and types live in `packages/config` and `packages/types`. This is a pnpm monorepo: Docker Compose at the repository root runs local services, GitHub Actions handles CI, Docker builds, deployment and Terraform workflows, and operational scripts and documentation live in `scripts/` and `docs/`. Authentication is JWT/Passport with seeded admin and clinician roles; the domain model covers medications, infusion checklists, checklist steps and audit events.

## Commands

Commands below come from the root and package manifests. `pnpm typecheck`, `pnpm test`, both single-test commands and the non-fixing lint equivalents were verified. Build, the lint scripts as written, e2e tests and Docker startup were not run during onboarding.

```bash
pnpm install                                      # workspace install; ask first, it changes node_modules and the lockfile
pnpm --filter @phenol/types build                 # build shared types (used by scripts/setup.sh)
pnpm build                                        # build web, then API (defined; not run here)
pnpm dev                                          # run web and API via concurrently; needs PostgreSQL separately
pnpm typecheck                                    # tsc --noEmit in both apps (verified)
pnpm test                                         # all unit tests in both apps (verified)
pnpm --filter @phenol/api test -- src/auth/auth.service.spec.ts        # single API test (verified)
pnpm --filter @phenol/web test -- tests/components/LoginForm.test.tsx  # single web test (verified)
pnpm --filter @phenol/api exec eslint "{src,apps,libs,test}/**/*.ts"    # non-fixing API lint (verified)
pnpm --filter @phenol/web exec next lint                                # non-fixing web lint (verified)
pnpm lint                                         # root lint; API script uses --fix, so review the diff afterwards
pnpm --filter @phenol/api test:e2e                # e2e health tests; needs a live database, not run here
docker compose -f docker-compose.dev.yml up -d    # local services from the repository root, not infra/docker
bash scripts/backup-restore-drill.sh              # throwaway Docker dump/restore rehearsal; no credentials
```

There is no repository format script. Prettier configuration exists in `.prettierrc`, so use `pnpm exec prettier` directly when formatting is needed.

## Project layout

- `apps/web`: Next.js App Router pages under `src/app`, components under `src/components`, auth helpers under `src/lib`, Jest tests under `tests`.
- `apps/api`: NestJS modules for `auth`, `checklists`, `medications`, `users` and `health`; `common/prisma` owns `PrismaService`; `prisma/` holds the schema, migration, seed and generated client configuration.
- `packages/config`: shared TypeScript configs (`base.json`, `nextjs.json`).
- `packages/types`: shared interfaces; note that the API and web apps mostly define their own local types.
- `infra/docker`: production and development Dockerfiles for both apps. There is no `infra/terraform` directory even though CI and docs refer to it.
- `scripts`: setup, test, backup, restore, deployment and safe local backup/restore drill shell scripts.
- `docs`: the current deployment, backup/restore, free-hosting decision and CI notes; `README.md` at the root is the entry point with links into `docs/`.

## Conventions

- Use pnpm workspaces. Package names are scoped (`@phenol/api`, `@phenol/web`, `@phenol/types`, `@phenol/config`), but root scripts use unscoped `--filter api` and `--filter web`.
- In the API, keep controllers thin: guards and `@Roles(...)` at the controller or handler, validation DTOs with `class-validator`, business rules in services, and Swagger decorators on routes.
- The global `ValidationPipe` uses `whitelist: true` and `forbidNonWhitelisted: true`; unexpected request fields are rejected.
- Clinical state changes are explicit (`DRAFT`, `ACTIVE`, `COMPLETED`, `CANCELLED`) and should be recorded as audit events. Treat checklist and audit data as safety-critical.
- The frontend uses App Router client components marked `'use client'`, global CSS variables in `globals.css`, and no Tailwind.
- `.windsurfrules` explicitly forbids agents from performing Git actions such as commit, push or pull. A human must do those.

## Gotchas

- `.env` files are ignored locally and must never be committed or printed. Required names include `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `API_PORT`, `WEB_PORT`, `NEXT_PUBLIC_API_URL`, `SONAR_HOST_URL` and `SONAR_TOKEN`; use `.env.example` as the template.
- Compose files live at the repository root. `scripts/setup.sh` uses `docker compose -f docker-compose.dev.yml`; ignore any older self-hosted EC2 instructions that still mention `cd infra/docker`.
- `docker-compose.dev.yml` mounts `./scripts/init-db.sql` for database bootstrap. If a local `.env` still contains an example `JWT_SECRET`, rotate it before starting the API; `scripts/setup.sh` now does this automatically.
- The seed writes plaintext passwords; `pnpm --filter @phenol/api scripts:hash-passwords` converts stored passwords to bcrypt hashes.
- `.gitignore` ignores `prisma/migrations/`, so new Prisma migrations will not be staged normally.
- `apps/web/tsconfig.tsbuildinfo` is tracked and is rewritten by `pnpm typecheck`; do not include incidental changes to it in unrelated work.
- The users endpoint is a stub, and several frontend checklist pages are placeholders. Check for an existing implementation before assuming full behaviour.

## Working in this repo

For a change, run `pnpm typecheck`, `pnpm test` and the non-fixing lint equivalent for the touched package. If a change affects migrations, authentication, audit logging or workflow states, call that out for human review. Never run deploy scripts, Terraform apply, database resets, dependency installs/upgrades or Git-writing commands without explicit human instruction.
