# LinkBio — Data Model (Supabase PostgreSQL)

## Source of truth (2026-11-30)

- The schema is defined by **EOS-SOFT migrations** (`D:\EOS\EOS-SOFT\supabase/migrations/`, files `…_linktree_*.sql`), written as one squashed baseline in task **V2-26a** and run on Eosoft's shared Supabase database. Approved in `v2-proposal/social-page-ownership.md` and `v2-proposal/ga4-analytics.md`.
- This repo's `supabase/` (15 migrations, `supabase/tests/rls_test.sql`) is **legacy**: reference only until V2-26a lands, then removed (V2-26b). Do not add files there.
- This document describes the baseline. Sections marked _history_ record what was built before it.

## Conventions

UUID primary keys, `created_at`/`updated_at` timestamptz, snake_case, `auth.users` is the identity source. Our objects live in schema `linktree` (helpers in `linktree_private`), never in `public`. Every name in a shared namespace (cron jobs, edge functions, buckets, storage policies, vault secrets, env vars, helper and RPC names) carries a `linktree` prefix. Use DB constraints in addition to application validation. Store page configs in versioned `jsonb` snapshots.

## Entity relationships

```mermaid
erDiagram
 eosoft_social_pages ||--o| pages : "has one Linktree (cascade)"
 eosoft_user_social_page }o--|| eosoft_social_pages : assigns
 auth_users ||--o| profiles : has
 templates ||--o{ pages : initializes
 pages ||--o{ page_versions : versions
 pages ||--o{ url_redirects : redirects
 pages ||--o{ media_assets : uploads
 pages ||--o{ page_analytics_daily : "daily GA4 counts"
 page_analytics_daily ||--o{ page_analytics_daily_breakdown : details
```

Eosoft tables (`public.social_pages`, `public.user_social_page`, `public.users`, `public.allowed_emails`) are read, never written, by LinkBio.

## Tables (baseline)

### profiles

Minimal: `id uuid PK references auth.users(id) on delete cascade`, timestamps. Created lazily by `linktree_create_page`. Usernames have no URL role and onboarding is removed (Q-SP14); exact columns are fixed in V2-26a.

### templates

`id uuid PK`, `key text unique not null` (`classic`, `video-first`, `shop-grid`, …), `name text`, `description text`, `manifest jsonb not null` (regions, allowed block types, `themeDefaults` — validated by `TemplateSchema`), `default_config jsonb not null` (a `PageConfigSchema` starter), `schema_version int`, `is_active boolean`, `created_at`. Read-only to users. Starters exist **only** as rows seeded by EOS-SOFT migrations (Q-SP12); a starter change is a new EOS-SOFT migration.

### pages

`id uuid PK`, `social_page_id uuid not null unique references public.social_pages(id) on delete cascade`, `owner_id uuid null references profiles(id) on delete set null` ("created by", audit only), `template_id uuid references templates(id)`, `slug text not null unique` (system-wide, 3–30 chars, format rule, not in `linktree_private.linktree_reserved_names()` — check constraint), `status text check (status in ('draft','publishing','published','archived'))`, `draft_version_id`, `desired_version_id`, `live_version_id` (uuid, null), `created_at`, `updated_at`. Version FKs are added after `page_versions`; composite FKs `(id, *_version_id) → page_versions(page_id, id)` keep pointers within the page. `status` alone does not prove a new version is live.

### page_versions

`id uuid PK`, `page_id uuid references pages(id) on delete cascade`, `revision bigint not null`, `schema_version int not null`, `config jsonb not null` (validated by `PageConfigSchema` in `src/lib/schemas/site.ts`; no slug/owner inside), `created_by uuid null references profiles(id) on delete set null`, `created_at`, `unique(page_id, revision)`. Append-only: snapshot columns cannot be updated (trigger). Every draft save inserts `revision + 1`.

### url_redirects

`id uuid PK`, `page_id uuid references pages(id) on delete cascade`, `old_path text unique`, `new_path text`, `created_at`. Written only by `linktree_rename_page` for live pages. A rename deletes any redirect from the new path and points older paths straight at the new one (no chains, no loops). A redirect owned by another page makes its slug taken (`linktree_slug_held_by_other`).

### media_assets

`id uuid PK`, `page_id uuid references pages(id) on delete cascade`, `storage_bucket text`, `storage_path text`, `mime_type text`, `bytes bigint`, `created_at`. Bucket `linktree-media` is public-read; objects live under `<page_id>/…`. Never trust client-provided paths. Images of a hard-deleted Linktree stay orphaned in Storage (accepted 2026-11-30; a cleanup script must use the Storage API).

### Analytics: GA4 daily tables (`ga4-analytics.md` §5.4)

```text
page_analytics_daily
  date date, page_id uuid → pages(id) on delete cascade,
  views bigint ≥ 0, clicks bigint ≥ 0,
  property_id text, time_zone text, fetched_at timestamptz,
  primary key (date, page_id)

page_analytics_daily_breakdown
  date, page_id, kind text check (kind in ('block','source')),
  key text   -- 'product:<id>', 'link:<id>', 'social:<type>' … or '<source>/<medium>'
  count bigint ≥ 0,
  primary key (date, page_id, kind, key),
  foreign key (date, page_id) → page_analytics_daily on delete cascade
  -- at most 50 source keys per page and day; the rest fold into '(other)'

page_analytics_sync_state
  date date primary key, holder text, locked_until timestamptz,
  fetched_at timestamptz, row_count int, last_error text (fixed categories), updated_at
```

- Filled only by the EOS-SOFT edge function `linktree-ga4-sync` (cron `linktree-ga4-sync-3h`, every 3 hours; re-pulls today, D−1, D−2 in `Asia/Ho_Chi_Minh`, backfills up to 30 days).
- Zero rows are not stored: a date with `fetched_at` and no row means zero.
- `linktree_analytics_replace_day` replaces one date in one transaction (idempotent) and keeps only `page_id`s present in `pages`.
- Kept indefinitely (GA4 itself keeps 14 months); a page's rows go with the page (cascade).
- No `page_events`, `record_page_event` or `page_traffic` exist in the baseline.

### Catalog in the page config (V2-30, Q8 approved 2026-11-27)

The catalog is part of `page_versions.config` (`PageConfigSchema` → `catalog`). It is saved with each draft and frozen in each published version, so there are no catalog tables and no extra RLS.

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

### Not in the baseline

`companies`, `company_members`, `pages.company_id`, `social_pages` placeholder / `linktree_id`, `products`, `page_products`, `deployments`, `page_events`. Their history is below.

## Essential indexes

- `pages(slug)` unique; `pages(social_page_id)` unique.
- `page_versions(page_id, revision desc)`.
- `url_redirects(old_path)` unique.
- `page_analytics_daily` primary key `(date, page_id)`; an index on `(page_id, date)` for per-page range reads (recommended).

## Access model and RLS (`social-page-ownership.md` §3)

Definitions:

- **Active** = `public.is_active_app_user()`: `users.status = 'active'` and an active `allowed_emails` row. The floor of every policy and RPC, checked at the database even with an unexpired JWT.
- **Holder of P** = active, P in `public.own_social_page_ids()` (`user_social_page.holding_end_at IS NULL`), and `social_pages.status = 'active'`. Several holders at once are allowed; all may edit.
- **Elevated** = active and `users.permission` contains `admin`, `automation` or `superadmin` (`public.is_admin` / `public.is_automation`). Full rights on every Linktree, including hidden ones.
- **Access to page X** = holder of X's social page, or elevated. The same predicate decides reads and writes. No access answers 404 / 0 rows.

| Entity                                                    | anon         | Holder (own social page's Linktree)                    | Elevated (every Linktree)         | service_role                          |
| --------------------------------------------------------- | ------------ | ------------------------------------------------------ | --------------------------------- | ------------------------------------- |
| profiles                                                  | none         | own row                                                | own row                           | controlled                            |
| templates                                                 | none         | read active                                            | read active                       | seeded by migrations                  |
| pages                                                     | none         | read; create/save/publish/rename/delete via RPC        | same, for any page                | controlled                            |
| page_versions, url_redirects                              | none         | read; writes only via RPC                              | same, for any page                | controlled                            |
| media_assets, `linktree-media` objects                    | public URL   | read/insert/delete under `<page_id>/`                  | same, for any page                | controlled                            |
| page_analytics_daily, `_breakdown`                        | none         | read                                                   | read                              | write via `linktree_analytics_*`      |
| page_analytics_sync_state                                 | none         | read (floor only; coverage data)                       | read                              | write                                 |
| public live page (`linktree_get_published_page`)          | none         | none                                                   | none                              | execute (server-only secret key)      |

Rules:

- RLS is enabled on every table; every policy is `TO authenticated` and includes `(select public.is_active_app_user())`.
- `anon` gets **no** grant in `linktree` or `linktree_private`. Public pages are read on the server with the secret key.
- Helpers in `linktree_private` (`linktree_is_elevated`, `linktree_my_social_page_ids`, `linktree_can_access_page`, `linktree_can_access_page_folder`) are SECURITY INVOKER and call Eosoft's own definer helpers; `authenticated` may execute only these. Write RPCs are SECURITY DEFINER per EOS-SOFT rules (revoke `PUBLIC, anon` first, `assert_active_app_user()`, fixed `search_path`) and use `linktree_page_for(page_id)` (row lock, 404 without access).
- Child tables (`page_versions`, `url_redirects`, analytics) use the floor plus `exists (select 1 from linktree.pages p where p.id = page_id)`, so the pages policy decides access.
- Tests: `supabase/tests/linktree_access_test.sql` and `tests/linktree-migration.test.ts` in EOS-SOFT, plus its `rls-smoke.sql` and `anon-surface.sh`.

## Lifecycle (access follows the page, not the person)

| Event in Eosoft                          | Effect                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Social page reassigned                   | Old holder loses access on the next request; the new holder sees draft, live version and analytics.                     |
| No current holder                        | Only elevated users can read or write it; the public page stays live.                                                   |
| Social page `status <> 'active'`         | **Hidden:** public path and its old redirects answer 404; holders lose access; elevated users keep it. Nothing deleted. |
| Status back to `'active'`                | Live again with the same slug, versions and analytics.                                                                 |
| Social page hard-deleted                 | Linktree deleted in the same transaction (cascade), with versions, redirects, media rows and analytics. Slug freed.    |
| User disabled                            | All access denied at once (`is_active_app_user()`).                                                                    |

## Baseline files (EOS-SOFT, V2-26a)

1. `…_linktree_schema.sql`: schemas and grants, `profiles`, `templates`, `pages`, `page_versions`, `url_redirects`, `media_assets`.
2. `…_linktree_access.sql`: helpers, RLS with the floor, bucket `linktree-media` and its storage policies.
3. `…_linktree_rpcs.sql`: RPCs (`API_Contract.md`), `linktree_reserved_names()`, `linktree_slug_held_by_other`.
4. `…_linktree_templates_seed.sql`: latest starter per template (the only copy).
5. `…_linktree_analytics.sql`: GA4 daily tables, sync functions, trigger and cron.

## Data invariants

- `page_versions.page_id` must match the `pages.id` for each version pointer.
- A published version is immutable.
- Only a holder or an elevated user may publish; only RPCs move version pointers.
- One Linktree per social page (`unique (social_page_id)`); a Linktree cannot exist without its social page.
- Deleting a page removes its versions, redirects, media rows and analytics; Storage objects are not removed.

## History (legacy `supabase/` in this repo)

### Implementation notes (DB-01..06, 2026-11-24)

- Migrations: `supabase/migrations/2026112412*.sql`; tests: `supabase/tests/rls_test.sql`.
- `profiles.username` is null until claimed (ON-01), lowercase `^[a-z0-9][a-z0-9-]{2,29}$`, reserved route names blocked by a check constraint, and locked once set.
- `page_versions` are append-only (update blocked by trigger); every draft save inserts `revision + 1`. Composite FKs `(pages.id, *_version_id) → page_versions(page_id, id)` enforce that pointers stay within the page.
- Clients never insert/update `pages` or `page_versions` directly: `create_page(template_key, slug)` and `save_draft(page_id, expected_revision, config)` (security definer, `auth.uid()` checked, PostgREST `PT4xx` error codes: `SLUG_TAKEN`/`REVISION_CONFLICT` → 409, `USERNAME_REQUIRED` → 403). `status`, `desired_version_id`, `live_version_id`, deployments, redirects and events are server-only (service role).
- Storage bucket `media` was public-read with writes under `<auth.uid()>/`. Replaced on 2026-11-26 by `linktree-media/<company_id>/` (V2-10c); the baseline uses `linktree-media/<page_id>/`.
- `pages` originally had `unique(owner_id, slug)`; replaced on 2026-11-26 by a system-wide unique slug (V2-12b).

### Dated notes

- 2026-11-25: `rename_page(page_id, new_slug)` is a security definer function. It checks ownership, maps errors to PT400/403/404/409, and writes `url_redirects` only for pages that have a live version. A rename deletes any redirect from the new path and points older paths straight at the new one. Products stay in the page config (`catalog`). The `products` and `page_products` tables are unused for now.
- 2026-11-25: Publishing is on-demand. `publish_page(page_id, expected_revision)` is owner-only and returns `(revision, live_version_id, slug)`. It sets `desired_version_id` and `live_version_id` to the reviewed draft version and sets `status = 'published'`. `get_published_page(username, slug)` is the only public read path, granted to anon. It returns the live config, or `redirect_to` for an old path. Both functions are security definer because clients have no direct access to these tables. Both are covered by `supabase/tests/rls_test.sql`.
- 2026-11-25: Analytics. `record_page_event(username, slug, type, block_id, referrer_host, utm_source)` is security definer and executable only by `service_role`. The events route calls it with the server-only secret key. It records events only for live pages and returns false otherwise. `page_traffic(days)` is security definer for `authenticated` and returns the caller's own daily views and clicks, grouped by Asia/Ho_Chi_Minh day, for at most 90 days. Both are covered by `supabase/tests/rls_test.sql`.
- 2026-11-26 (V2-06): `PageConfig.theme` gains optional `fontSize` (`sm`/`md`/`lg`), `spacing` (`compact`/`normal`/`relaxed`) and `width` (`narrow`/`normal`/`wide`). Missing means the template default, so existing configs are unchanged and no migration is needed. Other values fail `PageConfigSchema`, so `saveDraft` rejects them.
- 2026-11-30: social-page ownership and GA4 analytics approved. Company tenancy, the role matrix, `page_events`, `record_page_event`, `page_traffic` and the anon public read are not carried into the EOS-SOFT baseline. Staging data is not migrated (start fresh, Q10).

### v2: Eosoft coexistence (2026-11-26)

Source: `eosoft-audit.md`. Option A (schema `linktree`) and the company role matrix were approved on 2026-11-26 and applied to Staging the same day (`project_summary.md`). The company model was superseded on 2026-11-30.

- **V2-10b (`20261126090000_linktree_schema.sql`):** all 10 tables moved to `linktree`, the 7 API functions to `linktree` and the 5 trigger helpers to `linktree_private`; the sign-up trigger called `linktree_private.handle_new_user` (name `on_auth_user_created` on Staging). Apps set `db.schema = "linktree"` (`DB_SCHEMA` in `src/lib/auth.ts`). The baseline has **no** auth trigger of ours, so there is no clash with Eosoft's `on_auth_user_created`.
- **Name isolation:** options were A (schema `linktree`, chosen), B (prefix `lt_` in `public`), C (map onto Eosoft's `sites`, `site_members`, …). A stays.
- **Company tenancy (V2-11a–c, `20261126100000_companies.sql`):** `companies`, `company_members (company_id, user_id unique, role)` with roles `super_admin`/`owner`/`admin`/`editor`/`viewer`, `pages.company_id`, policies joining `company_members`, RPCs checking `linktree_private.page_for(page, min_role)`. `pages.owner_id` became nullable (`on delete set null`). Replaced by the access model above.
- **`20261126110000_media_bucket.sql` (V2-10c):** bucket `linktree-media` under `<company_id>/`, `media_assets.company_id`; old `media` bucket removed (it was empty).
- **`20261126120000_global_slug.sql` (V2-12b/c, V2-13b):** system-wide unique slug, reserved names in `linktree_private.reserved_names()`, `-xxxx` suffixes for duplicates, `/{username}/{slug}` → `/{slug}` redirects, `slug_available`, `get_published_page(p_path)` (anon). Carried into the baseline with `linktree_` names, the page-keyed redirect hold and no anon grant.
- **`social_pages` placeholder:** `linktree.social_pages (…, linktree_id → pages on delete set null)` on Staging only. Replaced by `pages.social_page_id` → Eosoft's `public.social_pages`.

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

### Editor options in the EOS-SOFT integration

The v2 schema in `src/lib/schemas/page-v2.ts` validates these options for editor and published reads. `linktree_save_draft` accepts the resulting JSONB under the existing version, size and preset checks.

- **Collections** accept one list, grid, carousel or showcase of child elements. A collection cannot contain another collection, a profile, social links or a legacy block. The 100-element limit, ID uniqueness and one-per-page types apply across each page and its collections.
- **Element IDs** are 1–100 characters and exclude control characters. The editor uses control characters in its drop-zone IDs.
- **Profile header** uses `classic`, `hero` or `burst` in the profile element’s `props.headerLayout`. Missing values use Classic.
- **Social links** allow `mailto:` only for an email channel with one address and no query parameters. Other links use HTTP(S) or a same-site path.
- **Style overrides** include button finish and shadow, button text color, page text color, title color and title font. Missing overrides use the style defaults.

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
