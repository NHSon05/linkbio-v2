# LinkBio — Project Summary

## Project status

**State (2026-11-27):** v1 is built and merged. v2 (`plan.md`, `sprint-plan-v2.md`) is in progress.

- Sprint 6 (company tenancy, global `/{slug}`, 308 for old addresses) is merged and on Staging.
- Sprint 8 (catalog `/{slug}/{category}/{subcategory}`) is done on `feat/v2-sprint-8-catalog` with CI green, not merged yet.
- Open: V2-04a/b (interactive cache checks) and V2-05b (fixture seed, Google sign-in on Staging). Sprint 7 is blocked on Eosoft.

## Vision

An Eosoft Linktree: companies build Linktree pages from templates, publish them at a system-wide `/{slug}` with a catalog, link them from Eosoft Social Pages, and see views and clicks.

## Decisions

- Next.js App Router + TypeScript + Tailwind CSS v4 + shadcn/ui; Supabase (Postgres, Auth, Storage) with RLS; Vercel.
- JSONB page versions, Zod validation, one shared renderer for preview and public pages; content is separate from templates, so switching template keeps it.
- No user HTML/JS/CSS and no GrapesJS; developers convert approved designs (`template-authoring.md`).
- On-demand rendering with per-page cache tags; no full-site rebuilds; no Astro, CloudFront or build workers.
- v2 (approved 2026-11-26): system-wide `/{slug}` with suggested, editable slugs; `pages` stays the Linktree table, with members added beside it.

## Core success criterion

Two companies publish two different Linktrees from the same template at `/{slug}` addresses, edit them independently, and neither can see or change the other's drafts or data.

## Key risks / open decisions

See the open questions (SSO provider, shared Supabase ownership, slug rules, roles, catalog source, stale window, analytics) and risks in `sprint-plan-v2.md` and `plan.md`.

## Working agreement

Update this file after each completed task: date, task ID, changed files, verification performed, known limitations, and next task. Never mark a task complete solely because code was written.

## Change log

- 2026-11-30 V2-24c and V2-24d implemented (commit `87f7c16`, branch `feat/v2-24cd-social-pages`, not pushed).
  - `/` is now a social-page picker. Elevated users also get "Tất cả Linktree". `?page=` opens one editor and `?social=` is the deep link.
  - All RPCs use the `linktree_*` names. Error mapping lives in `src/lib/rpc-errors.ts`.
  - Sign-in is gated by `is_active_app_user()`, and `/auth/inactive` signs out inactive users.
  - Public reads go through the server-only secret-key client.
  - `/api/v1/events` and `PageTracker` are removed.
  - Checks run by the orchestrator: lint, typecheck, Vitest (275 passed) and build all passed.
  - Not verified against a database: the `is_active_app_user` call through `.schema("public")`, the elevated read of `social_pages`, and the `user_banned` callback mapping. E2E is skipped.
  - Follow-ups: `scripts/seed-demo.mjs` still uses the old RPCs; the docs need the new routes and the error mapping; there is no unsaved-changes prompt when leaving the editor.

- 2026-11-30 V2-26a baseline is on Eosoft's database (EOS-SOFT PRs #693 and #694, merged and applied by the team; not by an agent). Confirmed by the user: the 6 migration versions are recorded in `schema_migrations`, and the review fixes are present. Still open: run the SQL test suites, and add `linktree` to the Data API exposed schemas. The app on `main` still uses the company model, so it cannot run against this database until V2-24c and V2-24d land.

- 2026-11-30 Rebased onto `5f514ca` (v2 drag-drop builder). Conflicts were in docs only (both sides kept) plus `BioPage.test.tsx` and its snapshot, where the builder's v2 version was kept. **V2-24b is now partial:** the builder brought back tests that read `supabase/migrations` (`parity-fixtures.ts`, `page-v2.test.ts`, `site.test.ts`). They keep passing while the folder exists and must be detached when V2-26a lands. `20261130090000_builder_v2.sql` is being ported into the EOS-SOFT baseline. Checks after the rebase: lint, typecheck, Vitest (240 passed) and build all passed.

- 2026-11-30 V2-24g and V2-24b DONE (commit `6c7c414`, branch `feat/v2-social-page-ownership`, not pushed). Sign-in is Google only: the register, resend, confirm/verify, forgot-password and onboarding screens are removed. Reserved slug names now live only in the database; the frontend checks the slug format, and `APP_ROOTS` in `exists.ts` keeps `/api`, `/auth` and `/login` out of the public lookup. Tests use fixture configs and no longer read migrations. Checks run by the orchestrator: lint, typecheck, Vitest (146 passed) and build all passed. Not run: Playwright, because the e2e sign-up helper is skipped until V2-24c gives tests a way to start a session.

- 2026-11-30 Decisions (user), docs only, no code: one Linktree per social page; admin, automation and superadmin have full rights; `companies` and `company_members` are dropped; GA4 replaces our own tracking, with a daily pg_cron sync reusing `GCP_SERVICE_ACCOUNT_KEY_ADSCONEX` and a cookie consent banner; all database code moves to the EOS-SOFT repo as a squashed baseline (V2-26a–c). Proposals in `docs/v2-proposal/social-page-ownership.md` and `ga4-analytics.md` are pending approval. Updated `AGENTS.md`, `ARCHITECTURE.md` §11, `TASKS.md`, `.claude/agents/database.md` and `devops.md`. Docs that still describe company tenancy and our own analytics are listed in the proposals and get updated after approval.
- 2026-11-30 V2-53, V2-56, V2-57, V2-58 DONE on `feat/v2-drag-drop-builder` (`9d7510c`, `41f0932`, `35de197`): v2 element builder with dnd-kit, D4 enforced in SQL, publish refuses invalid drafts. Independent review: no critical/high; all findings fixed. CI run 46383212438 green: check, `rls_test` on real Supabase with the migration, Playwright 11/11. Migration applied to `link-bio-tree` 2026-11-30; deploy the app next (review M1).
- 2026-11-30 V2-53 SQL + V2-57/58 implemented, not yet DONE: migration `20261130090000_builder_v2.sql` (additive; v1/v2 `save_draft`, fresh element ids, v2 starters + `blank`), the v2 editor with an element list and dnd-kit drag-and-drop, server-side v2 validation. Verified locally: lint, typecheck, 234 Vitest, build, local-Postgres `rls_test` (stubbed auth/storage). Not run: E2E and RLS on real Supabase (no Docker), independent review, signed-in dashboard. Deploy rule: apply the migration, then deploy the app immediately (review M1).
- 2026-11-30 Save-draft fix: the generic "Không lưu được bản nháp" toast was the remote v1 `save_draft` rejecting v2 drafts (migrations `20261127090000`, `20261130090000` not applied). Pushed both to `link-bio-tree` (CLI labels it production); rolled-back RPC test passed (v2 save ok, wrong preset → `INVALID_CONFIG`). `saveDraft` now names `INVALID_CONFIG`/`TEMPLATE_NOT_FOUND` and shows the error code otherwise (in `41f0932`). Pending: deploy this branch's app (review M1), browser check of a save.
- 2026-11-30 V2-55 DONE, V2-56 partial: the shared renderer draws v2 elements; public pages and preview convert on read through `pageViewFromConfig`, so stored v1 drafts and published versions are untouched and keep the same visible blocks, order and links (parity tests). Old pages never 404 from v2 limits. Verified: lint, typecheck, 216 Vitest, build, `/shop-demo` screenshots. Not verified: signed-in dashboard preview, Staging data export. Blocked: V2-53 SQL migration (your approval), then V2-57/58 drag-and-drop.
- 2026-11-30 V2-54 DONE, V2-53 TS part done: v2 config schema, `toV2` converter and element registry as new exports (`src/lib/schemas/page-v2.ts`, `to-v2.ts`, `src/lib/elements/registry.ts`), not yet wired. Verified: lint, typecheck, 182 Vitest passed, 1 skipped. Pending: V2-53 SQL migration (needs approval).
- 2026-11-30 Sprint 10 planned from `linktree-requirements-2026-11-30.md` (V2-50..63; decisions D1–D4: Style → Preset, 5 presets + 3 styles, no auto-ranking, preset fixed after creation; ARCHITECTURE §11a, PLAN). V2-50 DONE: `scripts/seed-demo.mjs` (`pnpm seed:demo`, allowlisted to localhost/Staging, writes as the demo user via the dashboard RPCs) published the Facebook demo at `https://linkbio-v2.vercel.app/shop-demo` with catalog `/shop-demo/skincare/{serum,kem-duong}` and `/shop-demo/makeup`. Verified: dry run, 2 idempotent runs, all paths 200 (HIT), unknown category 404, lint, typecheck. Placeholders: product and social URLs (`example.com`), solid-colour images. V2-52 DONE: preset/style contract in ARCHITECTURE §11a and data-model ("v2 builder config"); 3 styles `light`/`dark`/`bento`; v1→v2 conversion on read. Docs only, facts checked against `src/templates`. Next: V2-51 (needs the user); V2-53 blocked on Q-B1 (add `card`, `subscribe` to the element library) and Q-B2 (Staging data counts).
- 2026-11-27 Sprint 8 (`feat/v2-sprint-8-catalog`, CI run 45965429564 green on `2b4b2f6`: 132 Vitest, `rls_test` all passed, 8/8 Playwright). Q8 approved: categories and subcategories live in the page config (draft and published snapshot), depth 2, products open the affiliate URL. V2-30a/b/c, V2-31a/b/c DONE; V2-32a DROPPED (publish already refreshes category routes through the page's cache tags); no migration. New routes `/{slug}/{category}` and `/{slug}/{category}/{subcategory}`. An exact old `/{username}/{slug}` address wins over a category, so links cannot be captured (independent review, high). Unknown categories and other 2–3 segment non-app paths answer a real 404. Internal links skip prefetch. The editor preview no longer follows internal links, which would drop the unsaved draft. Checked locally with `next build`/`next start` against Staging (read-only GETs only). Follow-ups in V2-31d.

- 2026-11-26: Sprint 6 migrations pushed to Staging after the merge of #10 (approved). Live read-only checks: 2 users → 2 companies with 2 owner rows, 0 pages without a company, slugs unchanged (no collisions), 4 redirects (3 old `/{username}/{slug}` addresses + 1 earlier rename collapsed to `/son-hong`), RLS on for every `linktree` table, only bucket `linktree-media`, anon has no access to companies/members/`slug_available`/`delete_page`/`record_page_event`, old `get_published_page(text, text)` gone. Staging site: `/tech-review` 200, old addresses 308, unknown paths 404. Not checked: the signed-in dashboard on Staging.

- 2026-11-30 `feat/name-slug` (V2-13b follow-up): the optional page name suggests a slug as the user types, including for Vietnamese names. The form explains that the display title is set in the editor. The suggestion follows the name until the user edits the slug. Lint, typecheck, production build, 132 Vitest, RLS and 9/9 Playwright passed locally and in CI on `3a95fe2`. Browser coverage includes clearing the name, keeping a manual slug and creating a page with a suffixed suggestion after a collision. The Preview for `3a95fe2` is ready and redirects visitors to Vercel sign-in. The signed-in Staging check is pending. [CI run](https://github.com/NHSon05/linkbio-v2/actions/runs/46342507295)
- 2026-11-26 Sprint 6 (`feat/v2-sprint-6`, CI green on `f762bc5`): company tenancy with the approved role matrix (V2-11a–d), bucket `linktree-media` (V2-10c), global `/{slug}` with 308 for old addresses (V2-12, V2-14), slug suggestion and availability check (V2-13b/c), RLS role-matrix and E2E suites (V2-15a/b). Verified: local Postgres and CI (real local Supabase) RLS suite, 7/7 Playwright, 67 Vitest, lint, typecheck, build; backfill tested on seeded duplicate and invalid slugs. Independent security review: no critical/high findings. Fixed M1 (an editor could save an oversized or invalid draft through a direct RPC call and lock the company out of the dashboard): a 512 KB cap in `save_draft` plus a dashboard fallback for unparsable drafts. Deferred: M2 to V2-11e, L1–L4 to V2-15c. Not done: migrations on Staging (needs approval), member management and company products (V2-11e).

- 2026-11-26: Staging is live at `https://linkbio-v2.vercel.app` on schema `linktree` (V2-10b DONE; live database checks and Data API verified). Cache check on Staging, read-only part: unknown path 404, published page 200 served from cache (HIT) with a stable content hash. Publish, rename and redeploy steps, the fixture seed script and Google sign-in on Staging are still open (V2-04a/b, V2-05b).

- 2026-11-26: Approved option A (schema `linktree`) and the role matrix. V2-10b is written: migration `20261126090000_linktree_schema.sql` moves our tables and functions out of `public`/`private` (re-creating function bodies with `linktree.` names, renaming the sign-up trigger), and the app's Supabase clients use `DB_SCHEMA`. Verified: RLS suite with 5 new isolation checks on local Postgres, 48 Vitest tests, lint and typecheck. Not yet: CI with real Supabase and E2E, and Staging (needs the schema exposed in the Dashboard first). The storage bucket rename is a separate task (V2-10c).

- 2026-11-26: V2-13a done. `src/lib/slug.ts` suggests a global slug from a title (Vietnamese accents removed, 3–30 chars, reserved names avoided, random 4-character suffix when needed); 6 tests; 48 tests total pass; lint and typecheck clean.

- 2026-11-26: Eosoft audit answers recorded (`eosoft-audit.md`). Eosoft's `public` schema already has `profiles`, `sites`, `site_members`, `site_versions`, `slug_redirects`, `site_traffic`, `builds`. Our current project is Staging/Demo; production will be Eosoft's project (Supabase Auth + Google). Tenant = company, five roles. Proposal in `data-model.md`: move our tables into schema `linktree` to avoid collisions, company membership, and a role matrix. All of this awaits approval. V2-23 deferred (Q5). `TASKS.md` sub-tasks updated.

- 2026-11-26: Sprint 5 audit and measurement. V2-02a: `docs/eosoft-audit.md` questionnaire for Hoàng (Q1–Q5, schema-only exports, no secrets), not sent yet. V2-04a: `scripts/cache-check.mjs <baseUrl> <path> [--steps publish,rename,redeploy]` (GET only) records status, `x-vercel-cache`, age, region, latency and a visible-text content hash. Verified locally: 404 for unknown paths, stable warm hash, failing exit code for a missing page. The interactive steps are not run yet.

- 2026-11-26: v2 is the plan of record. `docs/plan.md` now holds the v2 roadmap (v1 kept in git history); `AGENTS.md` invariants and the agent prompts (`architect`, `orchestrator`, `publisher`, `.claude/agents/AGENTS.md`) point to v2 (`/{slug}` target, on-demand rendering, no GrapesJS). `TASKS.md` adds day-sized v2 sub-tasks with owners, files, checks and status; startable now: V2-02a, V2-04a, V2-13a.

- 2026-11-26: Sprint 5 started on `feat/v2-sprint-5`. V2-06: font size, spacing and content-width steps in Design, applied by `BioPage` through the design-token variables (5 new tests, snapshots unchanged, screenshots checked). V2-07: `docs/template-authoring.md`; the starter tests now read every migration. Approved: `pages` keeps its name. Checks: lint, typecheck, 42 tests, build.

- 2026-11-26: v2 planning (no code). Reconciled `docs/plan.html` (Eosoft Linktree v2) with the built work in `docs/sprint-plan-v2.md`: Keep/Change/New/Drop for every v2 item, Sprints 5–9 (V2-01..43), and 12 open questions for Hoàng and the mentor. Decisions: system-wide `/{slug}` with suggested slugs; keep the JSON block/template model and one renderer (no user HTML, GrapesJS dropped). `TASKS.md` gets a v2 backlog section; history unchanged.

- 2026-11-26: Real 404 for missing public pages. With Cache Components the page streams its shell first, which fixes the status at 200, so `src/proxy.ts` now checks `/{username}/{slug}` before rendering (`src/lib/publishing/exists.ts`, using the anon `get_published_page` RPC and asking only for `redirect_to`) and rewrites missing pages to the not-found page with status 404. Found pages are remembered per instance for 60 s, so a public view usually skips the database. If Supabase errors, the request goes through. Verified locally against the live Supabase: unknown paths 404, app routes 200. 5 unit tests added; E2E now asserts status codes (runs in CI).

- 2026-11-25: Phase 7 (QA & CI). QA-01 adds Playwright E2E tests (`e2e/`, `playwright.config.ts`, `@playwright/test` 1.65.0) and a CI `e2e` job on a throwaway local Supabase that also runs `supabase/tests/rls_test.sql`. Adds `supabase/config.toml` (from `supabase init`), and third-party actions are pinned to SHAs. The E2E run found the bottom-right toasts covering the save/publish bar, so toasts now show at the top. Verified in CI run on `215835f`: all jobs green.

- 2026-11-25: Phase 6 (Analytics). AN-01 adds the events endpoint, public-page tracking and the `record_page_event` RPC (secret key only). AN-02 builds the Home metrics and chart from `page_traffic` and removes the mock traffic. Migration `20261125120000_analytics.sql` was pushed to Supabase on 2026-11-25. Checked live: anonymous visitors cannot record events or read traffic, and the local route reaches Supabase with the secret key. Still open: `SUPABASE_SECRET_KEY` in Vercel and a real view/click end to end. Verified: lint, typecheck, 29 tests, build, RLS suite (11 new assertions), local endpoint status codes. The renderer snapshots changed only by adding `data-block-id`, which I checked.

- 2026-11-25: Phase 5 started with PUB-01 and PUB-02, using on-demand publishing (decision 2026-11-25; ARCHITECTURE §2/§6/§9 updated). Adds migration `20261125110000_publishing.sql` (`publish_page`, `get_published_page`). The public route renders the live snapshot with `BioPage`, and the dashboard's "Xuất bản" is enabled. Verified: lint, typecheck, 26 tests, build, RLS suite (10 new assertions) on local Postgres. The migration was pushed to Supabase on 2026-11-25. Checked live: anonymous visitors cannot publish or read tables, and an unknown public path shows the 404 page but with HTTP 200 (soft 404, open). Not yet done: a signed-in publish end to end.

- 2026-11-25: Phase 4 (Renderer) finished. UI-02 adds the template desktop layouts through container queries and shows the desktop-only intro. Added render and snapshot tests in `src/lib/renderer/BioPage.test.tsx`, plus a `.tsx` include in the Vitest config. Verified: lint, typecheck, 26 tests, build, phone and desktop screenshots.

- 2026-11-25: Phase 3 finished in code. FE-05 adds image upload to Storage (the server checks file content). FE-06 keeps products in the page draft and drops the sample products. FE-07 adds rename slug with redirects for published pages, plus delete page. Verified: lint, typecheck, 19 tests, build, RLS suite on local Postgres, screenshot. Not verified against live Supabase. Migrations `20261125090000` and `20261125100000` were pushed to Supabase `link-bio-tree` on 2026-11-25 and checked over REST.

- 2026-11-25: Template editor. Adds the renderer (UI-01), template starter content (UI-03 migration, not yet pushed) and a form-based block editor with a live preview (UI-04). v1 block types are link, card, banner, video and shop. Verified with lint, typecheck, 17 tests, build and screenshots. Not verified against live Supabase data.

- 2026-11-24 — Sprint 1: D-02 (pnpm only), OPS-01 (GitHub Actions CI + Vitest, 14 tests), FE-02..04 (dashboard reads/creates/saves real pages via `create_page`/`save_draft`). Verified: lint, typecheck, tests, build, screenshots with sample props. Not verified: live sign-in → create → save against Supabase; D-03 pending (Supabase dashboard).

- 2026-11-24 — Migrations 20261124120000..120500 pushed to `link-bio-tree` (ufmapcififfzfmywivhm). Verified via REST with the anon key: 3 templates readable; pages, page_versions, products, page_events, deployments return 42501; `create_page` denied for anon. Full `rls_test.sql` not run against production.

- 2026-11-24 — ON-01: `/onboarding` username claim; dashboard redirects there until `profiles.username` is set. Verified: tsc, eslint, build, signed-out redirect. Migration push to `ufmapcififfzfmywivhm` blocked: the logged-in Supabase CLI account lacks access.

- 2026-11-24 — DB-01..06: six migrations + RLS test script. Verified on a local Postgres 18 with Supabase auth/storage stubs (Docker was unavailable): all migrations apply, all RLS assertions pass, and the suite fails when a leak is injected. Not yet run on real Supabase (Postgres 17) nor pushed to the hosted project.

- 2026-11-24 — D-01: page config schema v1 = `src/lib/schemas/site.ts` (from bio-link). Added `schemaVersion`, `PageConfigSchema` (stored shape, no slug). Updated API_Contract and data-model. Verified: `tsc`, `eslint`, `next build`. Not verified: runtime parse test (tsx not installed).
- 2026-11-24 — F-02a/FE-01a/FE-01b: shadcn UI + design tokens, Supabase auth (email + Google), dashboard UI at `/` on mock data. Verified by build and screenshots; real Google login not tested end-to-end.

- 2026-11-24 — Initial architecture, data model, plan, API contract, task list, and subagent instructions drafted. No code execution or migrations claimed.
- 2026-11-24 — DOC-01. Added `/orchestrate`, project orchestration rules, and the default Claude Code agent in `.claude/`. Validated the command and settings, all nine agent routes, and all 13 backlog owners. Live delegation remains untested. The first implementation task is F-01.
- 2026-11-24 — DOC-01. Configured six stage commands and four rules in `.claude/`. Verified project command registration in Claude Code, Markdown formatting, and agent routing. Live command execution remains untested. The first implementation task is F-01.
