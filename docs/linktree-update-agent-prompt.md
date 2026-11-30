# LinkBio Requirements Update — Agent Prompt

Act as the LinkBio project orchestrator. Read `docs/linktree-requirements-2026-11-30.md` and turn its T01–T14 proposals into a prioritized implementation backlog grounded in the current repository. This is a planning pass. Return the backlog in your response without editing files, deploying anything, or contacting anyone.

## 1. Verify the current state

Follow `AGENTS.md`. Read `docs/project_summary.md`, `docs/ARCHITECTURE.md`, `docs/data-model.md`, `docs/API_Contract.md`, `docs/plan.md`, `docs/TASKS.md`, and `docs/sprint-plan-v2.md`.

Inspect the current branch before assigning statuses. Start with `src/lib/schemas/site.ts`, `src/templates/`, `src/components/dashboard/editor.tsx`, `src/components/dashboard/workspace/`, `src/lib/renderer/`, `src/lib/publishing/`, the Supabase migrations, and the existing Vitest, Playwright, and RLS tests.

Verify these findings against the checkout:

- Template region `allow` and `max` rules apply in both the editor and renderer. Check where automatic ranking can override manual order.
- `save_draft` currently accepts `schemaVersion: 1`. Trace the config through `create_page`, `save_draft`, `publish_page`, and the public readers before proposing a rollout.
- The editor preview, public landing page, and Catalog already use `BioPage`. Identify what can be reused, including existing theme controls and name-to-slug behavior.

Distinguish what you verified in code, what prior documentation reports as tested, and what still needs verification in a deployed environment. Cite files, symbols, tests, or commits for material findings. Flag discrepancies between the docs and the branch.

## 2. Build two independent workstreams

### Facebook demo

Use existing functionality so the demo can proceed independently of the editor refactor. Break down fixture setup for a Linktree page, banners, products, and a Catalog; publishing to a publicly accessible environment; adding the landing page URL to a suitable Facebook page or profile; testing the signed-out journey on mobile and desktop; and handing the Facebook link to the mentor.

The journey is Facebook → Linktree → Catalog → product or affiliate URL. Identify prerequisites for account access, permissions, public hosting, and the mentor handoff.

### Visual Editor

Break the work into small, reviewable tasks. Propose an order covering the Preset/Style/Element contract; legacy compatibility and rollout; schema and RPC changes; Element Registry and shared renderer; editor operations and creation flow; drag-and-drop POC; and integrated verification. Identify which tasks can run in parallel and assign one owner to each shared file or contract.

Cover these acceptance criteria:

- Users can start blank or from a preset. Two pages created from the same preset have independent content and element IDs. Users can remove all sample elements, add any supported element, edit it, and reorder elements. Saved order survives reload and drives rendering for new configs.
- Style changes preserve content, IDs, and order. Both selection steps show realistic landing page previews through the shared renderer. Verify mobile and desktop preview parity with public output.
- The drag-and-drop POC covers reorder and adding from the library. Provide explicit add and move controls for keyboard and mobile users. Inspect existing dependencies and state before proposing dnd-kit or Zustand. Keep P1 features and P2 scope separate from P0, and account for capabilities the current editor already provides.
- Map existing v1 configs to the proposed model, including profile, social links, block IDs, regional order, theme defaults, Catalog, and legacy layouts such as Bento. Explain how existing drafts and published snapshots remain readable throughout rollout, whether a backfill is needed, and how rollback works. Treat the example v2 JSON as illustrative. State any layout tradeoffs before proposing a flat array as the new contract.
- Validate allowlisted properties, URLs, and size limits at the right boundaries. Preserve Supabase RLS, server-side ownership and role checks, and the existing draft and published snapshot model.
- Saving a draft leaves the public page unchanged. Failed publishes preserve the last live version. Successful publishes refresh the correct page and Catalog through existing per-page cache tags. Verify the rendered content and cache behavior on staging without requiring a first-request MISS. Preserve global slugs, Catalog routes, and legacy redirects.

## 3. Surface decisions and dependencies

List the unresolved choices about Preset/Style selection order, the MVP preset/style/element lists, changing presets on customized pages, per-element style overrides, technical limits, and the drag-and-drop library. For each decision, identify who needs to confirm it and which tasks it actually blocks. Label assumptions. Any proposal to replace content on an existing page must include a preview and explicit confirmation.

## 4. Return an execution-ready backlog

Start with a short summary of the verified baseline. Use a table with these columns:

```text
Task ID | Source requirement and existing V2 ID | Priority | Owner | Dependencies | Files in scope and boundaries | Acceptance criteria | Verification command or procedure | Status
```

Keep each task small enough for one PR. Map every T01–T14 requirement to a task or explain where it is already covered. Reuse existing IDs and tests where appropriate. Identify which documentation needs to be synchronized before and after implementation.

End with the proposed delivery sequence, parallelizable tasks, and the first one to three tasks that are ready to start. Mark work DONE only when its acceptance criteria are supported by observed evidence.
