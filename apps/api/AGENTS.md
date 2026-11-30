# Phenol API

> CLAUDE.md is a symlink to this file. Edit AGENTS.md directly; writing to CLAUDE.md may replace the symlink with a copy.

NestJS 10 and Prisma 5 service backed by PostgreSQL. Feature modules live under `src/`; `PrismaService` is exported once from `src/common/prisma`.

## Commands

```bash
pnpm --filter @phenol/api prisma:generate             # generate Prisma client
pnpm --filter @phenol/api prisma:migrate              # prisma migrate dev; needs a running database
pnpm --filter @phenol/api prisma:seed                 # seed roles, users and medications
pnpm --filter @phenol/api scripts:hash-passwords      # bcrypt-hash stored plaintext passwords
pnpm --filter @phenol/api typecheck                   # verified
pnpm --filter @phenol/api test                        # unit tests, verified
pnpm --filter @phenol/api test -- src/auth/auth.service.spec.ts  # single test, verified
pnpm --filter @phenol/api test:e2e                    # health e2e, needs a database; not run during onboarding
pnpm --filter @phenol/api exec eslint "{src,apps,libs,test}/**/*.ts"  # non-fixing lint, verified
pnpm --filter @phenol/api build                       # defined; not run during onboarding
pnpm --filter @phenol/api lint                        # ESLint with --fix; review the diff afterwards
```

## Layout

- `src/auth`: local/JWT strategies, guards, roles decorator, login DTO and service.
- `src/checklists`, `src/medications`: controllers plus services holding the business rules.
- `src/users`: currently a stub that returns an empty list.
- `src/health`: liveness, readiness, read-only warm-up (`GET /health/warm`) and database check routes.
- `src/common/prisma`: `PrismaService` lifecycle and the shared module.
- `prisma/`: `schema.prisma`, initial migration, `seed.ts`.
- `scripts/hash-passwords.ts`: one-off password conversion script.
- `test/health.e2e-spec.ts`: e2e tests that need a live database.

## Conventions and gotchas

- Controllers use `@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles('ADMIN', 'CLINICIAN')`; keep business logic in services.
- Request bodies are validated by class-validator DTOs and the global `ValidationPipe`; keep DTOs in `dto/` directories. DTO fields carry `@ApiProperty`/`@ApiPropertyOptional`, and protected routes document `401`/`403` plus route-specific `400`/`404`/`409` using `src/common/swagger/api-errors.ts`.
- Checklist `patientId` is an opaque internal reference matching `^PT-[A-Z0-9-]{6,32}$`; never accept names, dates of birth, NHS numbers or MRNs. `CreateChecklistDto` enforces this.
- Persist explicit state transitions and audit events for checklist actions. Each write and its audit event share one Prisma transaction. Audit IP addresses come only from Express `req.ip` with an explicit `TRUST_PROXY_HOPS` setting; never read client-supplied `X-Forwarded-For` or `CF-Connecting-IP` directly. User agents are stripped of control characters and capped at 300 characters.
- Requests use an in-memory fixed-window rate limiter keyed on Express `req.ip`; only `/health` and `/health/live` are exempt, `/health/ready` and `/health/warm` are throttled because they wake Neon, and `/auth/login` has a stricter bucket. The defaults suit one API process only, so use a shared store before scaling out. Swagger `/api/docs` is disabled in production unless `ENABLE_SWAGGER_IN_PRODUCTION` is explicitly `true` or `1`.
- Workflow modules are always registered outside production. In production they are omitted unless `ENABLE_WORKFLOW_ROUTES` is explicitly `true` or `1`, so an ordinary deploy cannot expose clinical routes. Keep it `false` until proxy trust is confirmed, the managed backup/restore rehearsal is complete, the pilot hosting decision is recorded and post-exposure smoke tests are planned, and only change it with explicit human approval.
- `prisma:migrate` runs `prisma migrate dev`, not `migrate deploy`, and `.gitignore` ignores `prisma/migrations/`; raise this before using migrations in a deployment context.
- The seed stores plaintext passwords until `scripts:hash-passwords` is run. Do not add real credentials to seed or test fixtures.
- Do not run Git-writing commands from this package; `.windsurfrules` requires a human to handle them.
