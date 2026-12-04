# AGENTS.md — LinkBio Agent Router

**Start here.** Read `docs/project_summary.md`, `docs/ARCHITECTURE.md`, `docs/data-model.md`, `docs/API_Contract.md`, `docs/plan.md`, and `docs/TASKS.md` before delegation.

| Task type                            | Subagent                         |
| ------------------------------------ | -------------------------------- |
| Coordination, integration, status    | `.claude/agents/orchestrator.md` |
| Architecture, schemas, API decisions | `.claude/agents/architect.md`    |
| Supabase migrations and RLS (in EOS-SOFT) | `.claude/agents/database.md` |
| Next.js dashboard and auth           | `.claude/agents/frontend.md`     |
| Visual editor and renderer           | `.claude/agents/ui-editor.md`    |
| Static publishing and redirects      | `.claude/agents/publisher.md`    |
| Events, reporting and ranking        | `.claude/agents/analytics.md`    |
| Unit/E2E/security tests              | `.claude/agents/qa.md`           |
| CI/CD, Vercel, cron, monitoring      | `.claude/agents/devops.md`       |

## Delegation procedure

1. Orchestrator selects an unblocked task ID, acceptance criteria and dependencies.
2. Route it to the specialist with explicit owned files, forbidden files and required tests.
3. Parallelize only independent, non-overlapping file changes when supported.
4. Require a report of changed files, observed test results and blockers.
5. Orchestrator verifies and integrates, then updates `TASKS.md` and `project_summary.md`.

## Global invariants

- Next.js App Router + TypeScript + Tailwind CSS v4 + Supabase + Vercel.
- Plan of record: `docs/plan.md` (v2) and `docs/sprint-plan-v2.md`. Database and SSO tasks wait for the open questions there.
- URL (v2 target, approved 2026-11-26): system-wide `/{slug}` and `/{slug}/{category}/{subcategory}`; immutable page ID; reserved names rejected. The code serves `/{username}/{pageSlug}` until Sprint 6 migrates it; keep that working and redirect old URLs.
- Validate JSON-driven UI; never execute arbitrary user HTML/JS/CSS.
- Enforce Supabase RLS and server-side ownership (later company role) checks.
- Our database objects live in schema `linktree` (helpers in `linktree_private`), never in `public`: Eosoft's shared project already uses `public.profiles`, `sites`, `site_members`, and more.
- **Database code lives in the EOS-SOFT repo (`D:\EOS\EOS-SOFT`), not here (decided 2026-11-30).** Create every new migration, RLS policy, database function, Supabase Edge Function and pg_cron job there: `supabase/migrations/` and `supabase/functions/` of EOS-SOFT, timestamps after its newest migration, names prefixed `linktree`. Follow EOS-SOFT's `AGENTS.md`, list new tables and functions there, and work on a new EOS-SOFT branch, never on a branch someone else has checked out. Do not add files under this repo's `supabase/`. This repo's 15 migrations are replaced by a squashed baseline in EOS-SOFT (V2-26a); until it lands they are reference only. Production runs on Eosoft's shared database. The current Staging Supabase project is test data only. LinkBio CI does not run the database.
- Draft != published != live; a failed publish keeps the last live version.
- Public pages render on demand and are cached per page (`'use cache'` + `cacheTag`, refreshed with `updateTag`); no full-site rebuilds. Do not introduce Astro, CloudFront, GrapesJS or dedicated workers without approval.
- Never fabricate completed tests, deployments or subagent execution.

## Start orchestration

The Claude Code project settings load `orchestrator` as the main agent. Use `/plan`, `/implement`, `/review`, and `/test` to run individual stages. Use `/commit` to create a local commit and `/push` to publish commits. Use `/orchestrate <task ID or goal>` to coordinate a specific task or `/orchestrate` to start the next unblocked implementation task.

## Git workflow (two remotes)

- `origin` = `chuonghd/eos-linktree`, the source of truth. Pull only from `origin/main`. PRs are merged here.
- `son` = `NHSon05/linkbio-v2`, deploy and test only (Vercel). Never open or merge PRs there and never pull from it; only push to it. Its `main` mirrors local code: `git push --force-with-lease son feat/review:main`.
- Agent worktrees (e.g. Orca): start each branch from the latest `origin/main` (`git fetch origin && git switch -c feat/<name> origin/main`), never from an old or already squash-merged branch. Commit your work before reporting done; merges only take commits.
- Integration: on `feat/review`, run `scripts/integrate.sh --push <branch>...` (merges `origin/main` and the branches, runs typecheck, lint and tests, pushes to `son` for a Preview). Then push `feat/review` to `origin` and open the PR there.
- After `origin` squash-merges a PR, continue on a new branch from `origin/main`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
