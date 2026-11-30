# LinkBio — Data Model (Supabase PostgreSQL)

## Conventions

UUID primary keys, `created_at`/`updated_at` timestamptz, snake_case, `auth.users` is the identity source. Use DB constraints in addition to application validation. Store page configs in versioned `jsonb` snapshots.

## Entity relationships

```mermaid
erDiagram
 auth_users ||--|| profiles : has
 profiles ||--o{ pages : owns
 templates ||--o{ pages : initializes
 pages ||--o{ page_versions : versions
 pages ||--o{ deployments : deploys
 pages ||--o{ page_products : includes
 products ||--o{ page_products : assigned
 profiles ||--o{ media_assets : uploads
 pages ||--o{ page_events : records
 pages ||--o{ url_redirects : redirects
```

## Tables

### profiles

`id uuid PK references auth.users(id) on delete cascade`, `username citext unique not null`, `display_name text`, `created_at`, `updated_at`. Enforce username regex/length and reserved names in server logic + database check or reserved-name table.

### templates

`id uuid PK`, `key text unique not null` (`classic`, `video-first`, `shop-grid`), `name text`, `description text`, `manifest jsonb not null` (regions, allowed block types, `themeDefaults` — validated by `TemplateSchema`), `default_config jsonb not null` (a `PageConfigSchema` starter), `schema_version int`, `is_active boolean`, `created_at`. Read-only to ordinary users.

### Implementation notes (DB-01..06)

- Migrations: `supabase/migrations/2026112412*.sql`; tests: `supabase/tests/rls_test.sql`.
- `profiles.username` is null until claimed (ON-01), lowercase `^[a-z0-9][a-z0-9-]{2,29}$`, reserved route names blocked by a check constraint, and locked once set.
- `page_versions` are append-only (update blocked by trigger); every draft save inserts `revision + 1`. Composite FKs `(pages.id, *_version_id) → page_versions(page_id, id)` enforce that pointers stay within the page.
- Clients never insert/update `pages` or `page_versions` directly: `create_page(template_key, slug)` and `save_draft(page_id, expected_revision, config)` (security definer, `auth.uid()` checked, PostgREST `PT4xx` error codes: `SLUG_TAKEN`/`REVISION_CONFLICT` → 409, `USERNAME_REQUIRED` → 403). `status`, `desired_version_id`, `live_version_id`, deployments, redirects and events are server-only (service role).
- Storage bucket `media` is public-read; writes only under `<auth.uid()>/`.

### pages

`id uuid PK`, `owner_id uuid not null references profiles(id)`, `template_id uuid references templates(id)`, `slug text not null`, `status text check (status in ('draft','publishing','published','archived'))`, `draft_version_id uuid null`, `desired_version_id uuid null`, `live_version_id uuid null`, `created_at`, `updated_at`, `unique(owner_id,slug)`. Add version FKs after creating page_versions to avoid circular creation dependency. `status` alone does not prove a new version is live.

### page_versions

`id uuid PK`, `page_id uuid references pages(id) on delete cascade`, `revision bigint not null`, `schema_version int not null`, `config jsonb not null` (validated by `PageConfigSchema` in `src/lib/schemas/site.ts`; no slug/owner inside), `created_by uuid references profiles(id)`, `created_at`, `unique(page_id,revision)`. Treat published snapshots as immutable. Draft updates can create a new version per save or use a separate mutable draft with revision tracking.

### media_assets

`id uuid PK`, `owner_id uuid`, `storage_bucket text`, `storage_path text`, `mime_type text`, `bytes bigint`, `visibility text`, `created_at`. Enforce storage ownership in policies; never trust client-provided paths.

### products

`id uuid PK`, `owner_id uuid`, `title text`, `destination_url text`, `image_asset_id uuid`, `created_at`, `updated_at`. Only allow safe URL schemes.

### page_products

`page_id uuid`, `product_id uuid`, `position int`, `visible boolean`, primary key `(page_id,product_id)`; verify product owner matches page owner (server logic or trigger).

### deployments

`id uuid PK`, `page_id uuid nullable`, `requested_version_id uuid`, `provider_deployment_id text`, `status text check (status in ('queued','building','ready','failed','superseded'))`, `error_message text`, `created_at`, `completed_at`. A global build can affect multiple pages: for production, prefer a separate `release_deployments` + `release_pages` association rather than assuming one deployment per page.

### url_redirects

`id uuid PK`, `page_id uuid`, `old_path text unique`, `new_path text`, `created_at`. Prevent redirect loops and path collisions.

### page_events

`id bigint generated always as identity PK`, `page_id uuid`, `event_type text check (event_type in ('view','click'))`, `block_id text null`, `referrer_host text null`, `utm_source text null`, `occurred_at timestamptz default now()`. Use aggregate tables/materialized views for reporting at scale.

### Catalog in the page config (V2-30, Q8 approved 2026-11-27)

The catalog is part of `page_versions.config` (`PageConfigSchema` → `catalog`). It is saved with each draft and frozen in each published version, so there are no catalog tables and no extra RLS. `products`/`page_products` stay unused.

```text
catalog: {
  products:    [{ id, title, url (http/https), affiliateUrl?, image?, price?, currency?, visible? }]
  collections: [{ id, name, items: productId[] }]            // shop blocks (FE-06)
  categories:  [{ id, slug, name, items: productId[],        // /{slug}/{category}
                  children: [{ id, slug, name, items }] }]   // /{slug}/{category}/{subcategory}
}
```

Validated by Zod (`src/lib/schemas/site.ts`, tests in `src/templates/catalog.test.ts`):

- **Depth:** at most 2 levels. A subcategory cannot have `children`.
- **Slugs:** `^[a-z0-9][a-z0-9-]{0,39}$`, unique among siblings (top level per page, subcategories per parent). The same subcategory slug may appear under two parents.
- **Ids** are unique across the tree, and every `items` entry must name an existing product.
- **Limits:** up to 50 categories, 50 subcategories each, and 500 items per category.
- **Listing:** a category lists its own items, then its subcategories' items, each product once. Hidden products (`visible: false`) are never listed.

## Essential indexes

- `profiles(username)` unique (case-insensitive).
- `pages(owner_id, slug)` unique; `pages(owner_id, updated_at desc)`.
- `page_versions(page_id, revision desc)`.
- `page_events(page_id, occurred_at desc)` and optionally partition by month at scale.
- `deployments(status, created_at)`.

## RLS policy matrix

Since V2-11 (2026-11-26) access follows the company, not the page creator. "Member" = any role in the page's company.

| Entity                                 | Anonymous                                 | Company member                                                    | Service role        |
| -------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------- | ------------------- |
| profiles                               | read claimed profiles (public fields)     | update own                                                        | controlled          |
| templates                              | read active                               | read active                                                       | admin write         |
| companies, members                     | none                                      | read own company and own membership row; no writes                | controlled          |
| pages                                  | none (public reads via RPC)               | read company pages; create/publish/rename/delete via RPC (admin+) | controlled          |
| page_versions                          | none                                      | read company drafts; save via `save_draft` (editor+)              | controlled          |
| media_assets, `linktree-media` objects | public URL only                           | read company media; upload into `<company_id>/` (editor+)         | controlled          |
| products, page_products                | none                                      | CRUD own (still per user, V2-11e)                                 | controlled          |
| deployments, redirects                 | none (redirects via `get_published_page`) | read for company pages                                            | write               |
| page_events                            | none                                      | daily aggregates via `page_traffic` (company)                     | `record_page_event` |

Policies join `company_members` on `user_id = auth.uid()`. RPCs check the role with `linktree_private.page_for(page, min_role)`: another company's page answers 404, a role that is too low 403. `supabase/tests/rls_test.sql` tests every row of this table and the role matrix.

## Migration sequence

1. Extensions (`citext`), profiles, templates, pages.
2. page_versions, add version pointers to pages.
3. products, page_products, media_assets.
4. deployments, url_redirects, events.
5. RLS/policies, triggers, indexes, seed templates, RLS tests.

## Data invariants

- `page_versions.page_id` must match the `pages.id` for each version pointer.
- A published version is immutable.
- Only owner may initiate publish; only trusted server may transition live deployment state.
- Deleting a page must account for public URLs, redirects and media cleanup.

- 2026-11-25: `rename_page(page_id, new_slug)` is a security definer function. It checks ownership, maps errors to PT400/403/404/409, and writes `url_redirects` only for pages that have a live version. A rename deletes any redirect from the new path and points older paths straight at the new one. Products stay in the page config (`catalog`). The `products` and `page_products` tables are unused for now.

- 2026-11-25: Publishing is on-demand. `publish_page(page_id, expected_revision)` is owner-only and returns `(revision, live_version_id, slug)`. It sets `desired_version_id` and `live_version_id` to the reviewed draft version and sets `status = 'published'`. `get_published_page(username, slug)` is the only public read path, granted to anon. It returns the live config, or `redirect_to` for an old path. Both functions are security definer because clients have no direct access to these tables. Both are covered by `supabase/tests/rls_test.sql`.

- 2026-11-25: Analytics. `record_page_event(username, slug, type, block_id, referrer_host, utm_source)` is security definer and executable only by `service_role`. The events route calls it with the server-only secret key. It records events only for live pages and returns false otherwise. `page_traffic(days)` is security definer for `authenticated` and returns the caller's own daily views and clicks, grouped by Asia/Ho_Chi_Minh day, for at most 90 days. Both are covered by `supabase/tests/rls_test.sql`.

- 2026-11-26 (V2-06): `PageConfig.theme` gains optional `fontSize` (`sm`/`md`/`lg`), `spacing` (`compact`/`normal`/`relaxed`) and `width` (`narrow`/`normal`/`wide`). Missing means the template default, so existing configs are unchanged and no migration is needed. Other values fail `PageConfigSchema`, so `saveDraft` rejects them.

## v2: Eosoft coexistence (proposal, 2026-11-26)

Source: `eosoft-audit.md`. Option A and the role matrix were approved on 2026-11-26. The schema move (V2-10b) is written and tested locally, but not yet applied to Staging. Merging into Eosoft's project waits for Eosoft's column-level DDL.

**V2-10b (`20261126090000_linktree_schema.sql`):**

- All 10 tables move to `linktree`, with their data, RLS, indexes, triggers and grants.
- The 7 API functions move to `linktree`, and the 5 trigger helpers to `linktree_private` (no client access). Schema `private` is dropped.
- The sign-up trigger on `auth.users` now calls `linktree_private.handle_new_user`. It keeps the name `on_auth_user_created` on Staging, because only the owner of `auth.users` (`supabase_auth_admin`) may rename it. Merging into Eosoft's project needs a baseline migration that creates it as `linktree_on_auth_user_created`, since Eosoft likely uses the default name.
- `linktree` gets Supabase-style default privileges, so later tables behave like `public`.
- App clients set `db.schema = "linktree"` (`DB_SCHEMA` in `src/lib/auth.ts`).
- The Data API must expose `linktree`: `supabase/config.toml` locally; the Dashboard (Data API, Exposed schemas) on Staging.
- Not moved yet: storage bucket `media` and its `storage.objects` policies (V2-10c).

### Environments

| Project                | Role                                                                                          | Tables                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `link-bio-tree` (ours) | **Staging/Demo** from 2026-11-26; Google sign-in; all migrations applied (dry run up to date) | ours, in `public` today                                                                                                            |
| Eosoft's Supabase      | Future production                                                                             | Eosoft's `public`: `sites`, `profiles`, `site_admins`, `site_members`, `site_versions`, `slug_redirects`, `site_traffic`, `builds` |

### Name isolation: dedicated schema `linktree` (recommended)

Our `public.profiles` has the same name as Eosoft's, and several of our tables duplicate Eosoft's (`pages`↔`sites`, `page_versions`↔`site_versions`, `url_redirects`↔`slug_redirects`, `page_events`↔`site_traffic`, `deployments`↔`builds`). Options:

| Option                                 | How                                                                                                                          | For                                                                               | Against                                                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **A. Schema `linktree`** (recommended) | `alter table public.x set schema linktree` on Staging; new tables created there; functions re-created with `linktree.` names | No renames; one place to grant, audit or drop; Eosoft's `public` is never touched | The schema must be added to the Data API's exposed schemas; every Supabase client call names it (`.schema("linktree")`) |
| B. Prefix `lt_` in `public`            | Rename every table (`lt_profiles`, `lt_pages`, …)                                                                            | No Data API setting                                                               | Renames touch every migration, function, policy and query; still shares `public` with Eosoft                            |
| C. Map onto Eosoft's tables            | Use `sites`, `site_members`, … directly                                                                                      | No duplicate data                                                                 | Needs column-level DDL first; Eosoft's semantics (e.g. `profiles` holding drafts) may not match ours                    |

Working plan: A on Staging now (Sprint 6, V2-10b), and decide per table between keeping it in `linktree` and moving to C once the DDL is known.

### Tenancy: company, not page owner

Q4: the tenant is the company; one user belongs to exactly one company.

- `linktree.companies (id uuid pk, name)`: Staging placeholder until Eosoft's company table is known.
- `linktree.company_members (company_id, user_id unique, role)`: `unique (user_id)` enforces one company per user. `role` is one of `super_admin`, `owner`, `admin`, `editor`, `viewer`.
- `pages.company_id` (not null after backfill). `owner_id` stays as "created by" for audit only. Each existing user becomes `owner` of their own company during the backfill.

### Role matrix (approved 2026-11-26)

| Action                                            | viewer | editor | admin | owner | super_admin |
| ------------------------------------------------- | ------ | ------ | ----- | ----- | ----------- |
| See the company's Linktrees, drafts and analytics | ✓      | ✓      | ✓     | ✓     | ✓           |
| Edit and save drafts, upload images               |        | ✓      | ✓     | ✓     | ✓           |
| Create, publish, rename, delete Linktrees         |        |        | ✓     | ✓     | ✓           |
| Manage members and roles (not `super_admin`)      |        |        |       | ✓     | ✓           |
| Grant `super_admin`                               |        |        |       |       | ✓           |

All checks stay inside one company. Cross-company access for Eosoft staff is **not** proposed: it would weaken tenant isolation, and it needs its own decision if required.

### Implemented in Sprint 6 (2026-11-26, local and CI; not yet on Staging)

- `20261126100000_companies.sql` (V2-11a–c):
  - `companies`, `company_members`, `pages.company_id`, with a backfill making each user `owner` of a company of their own.
  - `pages.owner_id` is now nullable with `on delete set null`, so pages outlive their creator. The `page_versions` immutability trigger therefore covers only the snapshot columns, which lets `created_by` be set to null.
  - RPCs follow the matrix, plus a new `delete_page`. Clients lose direct `delete` on pages.
  - Staging only: sign-up creates a personal company.
  - Not done: member management (owner/super_admin rows of the matrix, V2-11e); products are still per user.
- `20261126110000_media_bucket.sql` (V2-10c):
  - Bucket `linktree-media`, with objects under `<company_id>/` and writes by editor+. `media_assets.company_id` added.
  - The old `media` bucket and its policies are removed. On Staging it was empty, so nothing moved.
  - The migration refuses to run if the old bucket or `media_assets` has data.
- `20261126120000_global_slug.sql` (V2-12b/c, V2-13b):
  - `pages.slug` is unique system-wide, 3–30 chars, and not in `linktree_private.reserved_names()`, which `src/lib/reserved.test.ts` keeps in sync with `RESERVED_USERNAMES` and the app's top-level routes.
  - Duplicates and invalid slugs get `-xxxx`; the oldest page keeps the name.
  - Every live page's `/{username}/{slug}` becomes a redirect to `/{slug}`, and older redirects point straight to the final address.
  - A slug another company's redirect still uses counts as taken, so its old links can't be captured.
  - New: `slug_available`. Changed: `get_published_page(p_path)` and `record_page_event(p_slug, ...)`.
  - Read-only pre-check: `supabase/reports/slug_collisions.sql`.

### `social_pages` link

Staging placeholder: `linktree.social_pages (id uuid pk, company_id, name, linktree_id uuid references pages (id) on delete set null)`. Once Eosoft's DDL is confirmed, the real `social_pages` gets the same `linktree_id` column, and the placeholder is dropped.

## v2 builder config (proposed, V2-52/V2-53)

Contract: `ARCHITECTURE.md` §11a (presets, styles, element types, template mapping). This section gives the stored shape and the conversion rules. It stays a proposal until V2-53 lands.

### Shape (`page_versions.config`, `schemaVersion: 2`)

```jsonc
{
  "schemaVersion": 2,
  "presetId": "video-led", // = key of the page's linktree.templates row; never changes (D4)
  "styleId": "dark", // light | dark | bento
  "style": { "accent": "#E6CA9A", "fontSize": "lg" }, // partial overrides, allowlist in §11a.2
  "desktop": { "mode": "split", "columns": 2 }, // center | split | grid; columns 1–3
  "profile": {
    // page identity, unchanged from v1
    "title": "Tech Review",
    "subtitle": "…",
    "about": "…",
    "avatar": "https://…",
    "cover": "https://…",
    "socials": [{ "type": "tiktok", "url": "https://…" }],
  },
  "elements": [
    {
      "id": "el-profile",
      "type": "profile",
      "props": {},
      "styles": {},
      "visible": true,
    },
    {
      "id": "el-socials",
      "type": "social-links",
      "props": {},
      "styles": {},
      "visible": true,
    },
    {
      "id": "b-video",
      "type": "video",
      "props": { "title": "Video mới nhất", "url": "" },
      "styles": {},
      "visible": true,
    },
    {
      "id": "b-card-1",
      "type": "card",
      "props": { "text": "Series", "subtext": "…" },
      "styles": { "layout": "slide" },
      "visible": true,
    },
  ],
  "catalog": { "products": [], "collections": [], "categories": [] }, // unchanged, same path
  "source": { "platform": "tiktok", "pageId": "…" }, // unchanged, optional
  "nav": false, // unchanged, optional; no renderer reads it today
}
```

- **`profile` stays top-level**, and the `profile`/`social-links` elements only place it. The title is needed even after the owner deletes the Profile element: dashboard lists (`summaryOf`), the category page header (`CategoryView`) and the Bento footer all read it.
- **`catalog` stays at `config.catalog`.** The proxy reads `config->catalog->categories` in SQL (`src/lib/publishing/exists.ts`), so moving it would also break category routing.
- **Elements:**
  - `id` is 1–100 characters and unique within the page.
  - `type` is one of the registry types (§11a.4).
  - `props` is a strict Zod object per type. URLs go through `safeUrl` and video through `videoEmbed`.
  - `styles` is limited to `layout` (`stack`/`list`/`grid`/`slide`, default `stack`), `bg`/`accent` (`#rrggbb`) and `radius` (0–40).
  - `visible` defaults to `true`.
  - No HTML, CSS or class names are allowed anywhere. Unknown types fail on save, and the renderer skips them on read, as v1 does.
- **Removed from v1:** `template`, `theme` (folded into `style`), `layout`, `blocks`, and the block fields `hidden`, `pinned`, `score`, `publishedAt` and `size` (`isWide` is never called by the renderer).

### Limits

The `save_draft` cap stays: `octet_length(config::text) <= 524288` (512 KB), `PT400 INVALID_CONFIG`. Zod enforces these limits (proposed):

| What                                | Limit                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Elements per page                   | 100 (`profile`, `social-links`, `catalog`: at most 1 each)                                                  |
| `carousel.items`, `profile.socials` | 20 each                                                                                                     |
| `text` element body                 | 2,000 characters                                                                                            |
| Other strings / URLs                | 300 characters / 2,048 characters                                                                           |
| `catalog.products`                  | 500 (new). Today it has no cap, and it's the real risk to the 512 KB limit (categories are already capped). |

At about 2 KB per element, 100 elements is about 200 KB, which leaves room for the catalog.

### Additions after V2-53 (implemented 2026-11-30, no migration)

All validated by Zod in `src/lib/schemas/page-v2.ts`; `save_draft` only checks size and preset, so none needed SQL.

- **`collection` element:** `props: { title (≤300), layout: list | grid | carousel | showcase }` and `children: Element[]`, one level only. Children may not be `collection`, `profile`, `social-links` or `legacy`. The 100-element cap, unique ids and the one-per-page types (`catalog`, …) count children.
- **Element ids:** 1–100 characters, no control characters (`\u0000-\u001F`, `\u007F`); the editor reserves them for drop-zone ids. v1 ids with them convert to a generated `el-block…` id.
- **`profile.props.headerLayout`:** `classic | hero | burst` (missing = classic).
- **`socials`:** `mailto:` is allowed only on `type: "email"` (one strict address, no query); every other link stays `http(s)` or a same-site path.
- **`style` overrides:** `buttonStyle` (`solid | glass | outline`), `buttonShadow` (`none | soft | strong | hard`), `buttonText`, `text`, `title` (`#rrggbb`), `titleFont` (one of `FONTS`). Missing = the previous look (text colours still derived from the background). A theme switch clears them with the other style-owned keys.

### v1 → v2 conversion (`fromV1(config)`, pure and deterministic)

1. **Template:** `tpl = V1_TEMPLATES[config.template] ?? V1_TEMPLATES.classic`. These are frozen copies of today's 4 manifests. `presetId`, `styleId` and `desktop` come from the table in `ARCHITECTURE.md` §11a.5. `split` becomes `center` when the hero region renders nothing.
2. **Style:**
   - Start from the template's `themeDefaults` + `look`. Keep only the keys whose value differs from `STYLES[styleId]`.
   - Then apply the non-empty `config.theme` values (skip `""` and null, as `themeOf` does).
   - Invalid values are dropped, so the template value applies. Examples: a non-hex `bg`, or `radius` outside 0–40 (`radius` strings are converted with `Number`).
3. **Elements, in this order:**
   1. `profile` (`el-profile`), then `social-links` (`el-socials`). Both get a suffix if a v1 block already uses that id.
   2. Region by region, **hero, then main, then footer**. Each region's ids come from `layoutOf` (a config without regions puts everything in `main`). When v1 ranks the region (`rankOf`), `sortBlocks` runs **once**, which freezes the order visitors see today. The `pinned`/`score`/`publishedAt` fields are then dropped.
   3. Each block is mapped with §11a.4. `visible` is true only if v1 renders the block today: listed in `regionBlocks` (not `hidden`, allowed by `allow`, within `max`) and a type the renderer draws. Hidden blocks stay in their position.
   4. `styles.layout`: hero and footer blocks get `stack`. Main blocks get `list`/`grid`/`slide` from `variantOf` (`grid-2` becomes `grid`, `carousel` becomes `slide`).
   5. A Bento hero block gets `props.featured = true`.
   6. After main, a `catalog` element (`el-catalog`) is inserted if v1 renders the category chips (categories exist and no category-grouped shop block is shown).
   7. Blocks that are in `blocks[]` but in no region are appended at the end with `visible: false`.
   8. A block id placed twice gets `-2` on its second placement.
4. **Ids:** v1 block ids are kept, so `page_events.block_id` analytics continue. Same input, same output: no random ids.
5. **Copied unchanged:** `profile`, `catalog`, `source`, `nav`.

Tests (V2-53): every starter in the migrations (`site.test.ts` already parses them), the fixtures in `BioPage.test.tsx`, and a Staging export. The tests must show the same visible text, link targets and `data-block-id` set before and after conversion.

### Where conversion runs: on read (recommended)

| Option                                                                                                                                                                                             | For                                                                                                                                                                                                                                                                                   | Against                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **On read**: `siteFromConfig` calls `fromV1` when `schemaVersion` is missing or 1, then parses v2. This is equivalent to a Zod preprocess, but explicit because `fromV1` needs the v1 parse first. | All reads already pass through `siteFromConfig` (drafts in `pages.ts`, live pages in `published.ts`). Published snapshots stay byte-for-byte immutable, and the `forbid_update` trigger stays. The logic is TypeScript, tested with Vitest next to the renderer. Rollback = redeploy. | The v1 schema, `sortBlocks`/`regionBlocks` and the 4 frozen manifests stay in the code until no version pointer references a v1 config. Small CPU cost, and only on a cache miss (pages are `'use cache'`).                                                                                                                                                        |
| SQL migration                                                                                                                                                                                      | v1 code can be deleted at once                                                                                                                                                                                                                                                        | Rewriting `page_versions` breaks snapshot immutability and the update trigger. The alternative is to insert new v2 versions and repoint `live_version_id`, which publishes a snapshot nobody reviewed and bumps revisions under open editors (`REVISION_CONFLICT`). It also means rewriting the ranking, theme and allow/max logic in plpgsql, untested by Vitest. |

Drafts upgrade on their first save, because the app only writes v2. Live pages upgrade at their next publish. A read-only report (`supabase/reports/`) can show when v1 support may be removed: no `draft_version_id`/`live_version_id` that points at `schema_version = 1`.

**SQL changes V2-53 still needs:**

- `save_draft` accepts `schemaVersion` 1 or 2. This ships before the app writes v2, so an older deploy keeps working. Later it accepts 2 only.
- For v2, `save_draft` stores the config's `schema_version` (today it is hard-coded to 1). It checks `presetId` against the page's preset instead of looking up `template`, and it keeps the 512 KB cap.
- `create_page` gets the fresh-id copy from §11a.1.
- `templates` rows change as described in §11a.1.
- `get_published_page`, RLS and the proxy query are unchanged.

### Open questions (1–2 block V2-53; 3 blocks V2-59/V2-61 only)

1. **Library list.** Can `card` and `subscribe` join the 12 proposed elements (14 types)? Without them, every starter, every Bento page and the cards floating bar lose content, or need a lossy split into Text + Image + Button.
2. **Staging data audit before the conversion is frozen.** Run read-only counts of `config->>'template'` and of `blocks[*].type` across all draft and live versions, plus any non-hex `theme.bg`/`theme.accent`. The answer decides whether the "hidden" mapping for `hero-video`/`carousel`/`products`/`release`/`events` and the "drop unknown types" rule are enough, or whether a real type needs a renderer first.
3. **Style switch resets colour/font/radius overrides** (§11a.2). Confirm this is acceptable to the mentor, because it changes appearance values, not content. The alternative is to keep overrides, so switching style can look like it did nothing on converted Shop grid pages.
