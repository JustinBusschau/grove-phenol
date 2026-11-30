# Phenol web

> CLAUDE.md is a symlink to this file. Edit AGENTS.md directly; writing to CLAUDE.md may replace the symlink with a copy.

Next.js 14 App Router frontend in TypeScript. Pages live under `src/app`, shared UI under `src/components`, and auth helpers under `src/lib`.

## Commands

```bash
pnpm --filter @phenol/web dev     # Next.js dev server
pnpm --filter @phenol/web build   # defined; not run during onboarding
pnpm --filter @phenol/web start   # serve a production build
pnpm --filter @phenol/web typecheck  # verified
pnpm --filter @phenol/web test     # Jest unit tests, verified
pnpm --filter @phenol/web test -- tests/components/LoginForm.test.tsx  # single test, verified
pnpm --filter @phenol/web exec next lint  # non-fixing lint, verified
pnpm --filter @phenol/web lint     # next lint, defined
```

## Layout

- `src/app`: route pages, `layout.tsx` and global CSS. The checklist list, creation form (`/checklists/new`) and detail view (`/checklists/detail?checklist=<id>`) are implemented; the detail route uses a query string so it survives the static export.
- `src/components/Nav.tsx`: navigation and logout UI.
- `src/lib/auth.ts`: API calls and localStorage token/user helpers.
- `tests/components`: Jest/Testing Library component tests; Jest is configured through `next/jest`.

## Conventions and gotchas

- Use App Router conventions. Interactive pages and components are marked `'use client'`; prefer server components where no browser state is needed.
- Styling is global CSS with design variables in `globals.css`. There is no Tailwind setup.
- Auth state is held in `localStorage` keys `phenol_token` and `phenol_user`; never store sensitive data there beyond the existing JWT pattern without review.
- `API_BASE_URL` comes from `NEXT_PUBLIC_API_URL` with a localhost fallback in `src/lib/auth.ts`; pages should import it rather than declaring a second constant.
- Authenticated calls go through `src/lib/api-client.ts`: it attaches the bearer token, clears local auth on `401` and redirects to `/login?expired=1`, and surfaces `403` as a user-facing permission error without logging out.
- `src/app/dashboard/page.tsx` fetches medications through the API client. Checklist pages use the same client and enforce the opaque `PT-...` reference pattern before posting; medication management is still not implemented.
- Do not run Git-writing commands from this package; `.windsurfrules` requires a human to handle them.
