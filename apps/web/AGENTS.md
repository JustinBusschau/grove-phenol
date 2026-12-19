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

- `src/app`: route pages, `layout.tsx` and global CSS. Checklist runs are listed at `/checklists`, created at `/checklists/new` and viewed at `/checklists/detail?checklist=<id>`; the detail route uses a query string so it survives the static export (do not add `/checklists/[id]`). Patients are listed and searched at `/patients` and created at `/patients/new`. Generic process templates are listed at `/process-templates` with Active/Archived filters, created at `/process-templates/new`, and edited at `/process-templates/edit?template=<id>`; saving an edit creates a new active version and is restricted to admins. Admins can archive an active template from the list; archived versions remain viewable but cannot be edited. Active medications are listed at `/medications`, created at `/medications/new`, and edited at `/medications/edit?medication=<id>`; the edit route uses a query string for static-export compatibility. Medication edit manages pack-size variant definitions, replenishment deliveries of individual stock vials with lot/expiry, and vial availability; admins can correct a variant's label and pack size in place, which updates existing stock and delivery displays without re-stocking. Template create/edit lets admins declare optional labelled free-text fields for each step. Checklist detail shows those fields on active steps, saves their values when the step is completed, and shows the recorded values on completed steps. Checklist detail also shows available vials in expiry-first order, lets clinicians select exact vial(s) for active runs, shows lot/expiry/vial/delivery snapshots, and surfaces conflict errors.
- `src/components/Nav.tsx`: navigation and logout UI.
- `src/components/WorkSessionProvider.tsx`: shared on-demand availability state, five-minute heartbeat scheduling and wake errors for the login page.
- `src/lib/auth.ts`: API calls and localStorage token/user helpers.
- `src/lib/availability.ts`: public wake and keepalive calls plus localStorage helpers for the shared work window.
- `tests/components`: Jest/Testing Library component tests; Jest is configured through `next/jest`.

## Conventions and gotchas

- Use App Router conventions. Interactive pages and components are marked `'use client'`; prefer server components where no browser state is needed.
- Styling is global CSS with design variables in `globals.css`. There is no Tailwind setup.
- Auth state is held in `localStorage` keys `phenol_token` and `phenol_user`; never store sensitive data there beyond the existing JWT pattern without review. The shared work window uses `phenol_work_session` and contains only timestamps and durations.
- `API_BASE_URL` comes from `NEXT_PUBLIC_API_URL` with a localhost fallback in `src/lib/auth.ts`; pages should import it rather than declaring a second constant.
- Authenticated calls go through `src/lib/api-client.ts`: it attaches the bearer token, clears local auth on `401` and redirects to `/login?expired=1`, and surfaces `403` as a user-facing permission error without logging out.
- `src/app/dashboard/page.tsx` fetches medications through the API client. All API calls go through `apiRequest`. Checklist creation posts `patientId` and `templateId` (database IDs) after selecting existing records; it never asks users to type a raw patient reference.
- Patients are identified by a server-generated `PT-[A-Z0-9-]{6,29}` reference and the single signed-off display-label exception: `{PreferredName}{SurnameInitial}` exactly, for example `JustinB`, `BillR`, `CathyE`. Patient creation sends only `preferredName` and `surnameInitial`; do not add DOB, NHS/hospital numbers, MRN, full surname or free-text patient notes. Do not render a space or trailing dot in the display label.
- Do not run Git-writing commands from this package; `.windsurfrules` requires a human to handle them.
