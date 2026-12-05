# LinkBio — Architecture

## 1. Purpose

Eosoft link-in-bio app. A user signs in with Google (active `allowed_emails` row), picks one of their assigned Eosoft social pages, creates or edits that page's single Linktree from a system template, previews, saves a draft and publishes to a system-wide unique URL: `/{slug}`, `/{slug}/{category}`, `/{slug}/{category}/{subcategory}` on `https://lorelia.co`. Old `/{username}/{slug}` URLs answer 308.

## 2. MVP decisions

- Next.js App Router, TypeScript, Tailwind CSS v4, shadcn/ui.
- Supabase Auth, Postgres, Storage, Row Level Security (RLS).
- Zod-validated JSON schema and shared component renderer for editor preview and public pages.
- Vercel for dashboard runtime, static prerendering and CDN.
- **On-demand publishing (decision 2026-11-25, replaces rebuild-per-publish).** `dynamicParams = false` is not available with `cacheComponents` in Next.js 16. Public pages are rendered on first visit from the live snapshot, through a `'use cache'` function tagged per page, and stored. Publish, rename and delete call `updateTag()` for the affected paths, so a publish is live in seconds without a Vercel rebuild.
- Publish freezes the reviewed draft revision as `live_version_id` in one transaction; the previous live version stays until then.
- No separate build worker or Astro/CloudFront.

## 3. System diagram

```mermaid
flowchart TD
 U[User] --> D[Next.js Dashboard / Editor]
 D --> A[Supabase Auth]
 D --> DB[(Supabase Postgres + RLS)]
 D --> S[Supabase Storage]
 D --> P[Publish server action]
 P --> DB
 P --> H[Authenticated deploy trigger]
 H --> V[Vercel Next.js build]
 V --> DB
 V --> R[Shared JSON renderer]
 R --> C[Vercel CDN / static pages]
 W[Visitor] --> C
 W -->|after consent| G[GA4]
 G --> SY[EOS-SOFT cron + edge function linktree-ga4-sync]
 SY --> DB
 CR[Hourly reconciliation] --> H
```

## 4. Runtime boundaries

- **Dashboard:** authenticated, dynamic Next.js routes and server actions.
- **Public pages:** build-time data fetch and static HTML; no database query required for rendering a page view. Analytics is GA4 in the browser after consent, outside `BioPage`.
- **Build:** server-only Supabase credentials, restricted to CI/deployment environment. Never bundle service-role credentials into browser code.
- **Shared renderer:** trusted, schema-validated configuration; no arbitrary HTML/JS/CSS execution.

## 5. Routing and tenancy

- The signed-in picker is `/`. An editor opens at `/dashboard/{slug}`, with `/content`, `/shop`, `/design` and `/website` for its views. In-editor navigation keeps the draft in memory through Back and Forward.
- EOS-SOFT deep links `/?page=<page-id>` and `/?social=<social-page-id>` keep their destination through login and resolve the current editor slug using the employee's visible pages. An accessible Social Page without a Linktree opens the creation dialog.
- `/{slug}`, `/{slug}/{category}`, `/{slug}/{category}/{subcategory}`; slugs unique system-wide (database constraint). Usernames have no URL role.
- `page_id` UUID is stable across slug changes; analytics are keyed on it.
- Reserved names (app routes such as `/dashboard`, `/login`, `/api`, `/templates`, `/_next`, and removed ones such as `/register`, `/onboarding`) exist only in EOS-SOFT's `linktree_private.linktree_reserved_names()`. A new top-level route needs an EOS-SOFT migration deployed first.
- Renames of live pages create redirect records; the proxy answers 308 for them and 404 for unknown paths.
- The template slug is a template identifier, **not** the page's global public identifier.
- **Tenancy (approved 2026-11-30):** one Linktree per Eosoft social page (`pages.social_page_id`, unique, cascade on hard delete). Access follows the social page: its current holders (`user_social_page.holding_end_at IS NULL`, social page active) and elevated users (`admin`, `automation`, `superadmin`) have full rights; everyone else gets 404. A social page that is not active hides its Linktree (public 404, holders lose access) without deleting it. See `data-model.md`.

## 6. Editing and publishing

1. Login; select template.
2. Create owned page and deep-copy default config into a draft version.
3. Update draft using validated server-side writes; optimistic concurrency via revision/version. The editor autosaves 1 s after the last edit (`src/lib/draft-saver.ts`: one save at a time, publish waits for a running autosave). On `revision_conflict` autosave stops with one error; the editor keeps the edits and offers “Lưu đè bằng bản của tôi” (save over the latest revision, returned by `saveDraft`) or “Tải bản mới”.
4. Preview draft with same renderer as public page.
5. Publish (`publish_page(page_id, expected_revision)`) checks that the draft revision is the one the owner reviewed, then points `desired_version_id` and `live_version_id` at that immutable version. It is idempotent, and the page row lock serializes concurrent publishes.
6. The server action refreshes the page's cache tag (`updateTag`). The next visitor gets the new snapshot, rendered by the same `BioPage` as the preview.
7. Visitors read only through `linktree_get_published_page(p_path)` (server-only, secret key), which returns the live config or a redirect for a renamed page, never a draft, and nothing for a hidden page.

## 7. Rendering and styling

- `schemaVersion`, `templateId`, `theme`, `layout`, `blocks` (stable IDs, type, props, styles, visibility, responsive variants).
- Whitelist allowed block types and design-token values; use CSS variables for colors, radius, fonts, spacing.
- Fonts must be selected from an approved, licensed/hosted set; cap sizes, grid columns, URL schemes and media dimensions.
- Preview and public renderer share types/components; dashboard editor is client-side, public renderer defaults to server-side.
- Define schema migration functions when the format changes.

## 8. Security and performance

- RLS for all tenant-owned tables; server-side authorization for mutations and publish triggers.
- Supabase Storage policies separate private drafts and public published assets.
- Sanitize user-provided text and validate external URLs (`https:` only by default); reject `javascript:` and unsafe embeds.
- Rate-limit create/edit/publish and the slug check. There is no event endpoint (GA4).
- Analytics: no gtag or Google request before consent; no user ids or full URLs sent; the dashboard reads daily aggregates only (`v2-proposal/ga4-analytics.md`).
- Index owner and published route lookups; pagination for dashboard lists.

## 9. Deployment strategy and tradeoffs

**Deployment order for database-dependent features.** Database changes live in EOS-SOFT and must reach a database before the LinkBio code that needs them is deployed against it. Wallpaper videos: apply `20261205090000_linktree_media_video.sql` (bucket `linktree-media` accepts mp4/webm up to 20 MB; `media_assets_mime_type_bytes_check`) first. Deployed without it, every video upload fails with “Không tải được video” and the uploaded object is removed; images and existing pages are unaffected. Picker order needs `20261205090100_linktree_picker_activity.sql`; without it LinkBio falls back to `updated_at`. Production migrations are applied by Eosoft's database owner, never from LinkBio. Migration timestamps must sort after EOS-SOFT main's newest file: Supabase tracks migrations by version only, so a duplicate version is silently skipped.

Code deploys rebuild the app; publishing does not. Public pages are cached per path (`cacheLife('max')`) and refreshed by tag on publish, rename and delete. A database outage throws instead of caching a 404. Risk: a deploy starts with an empty cache, so the first visit to each page after a deploy reads Supabase. Unknown paths also cache their 404 per path; add rate limiting at the edge if this is abused.

## 10. Explicit non-goals (MVP)

Arbitrary user HTML/JS, custom domains, multi-region workers, free-form (Elementor-style) canvas, free resizing, multi-level nested containers, undo/redo, ranking of any kind, complex n8n orchestration. Block-level drag-and-drop reordering is in scope (V2-58).

## 11. v2 direction (2026-11-26)

- Environments (2026-11-26): our Supabase project `link-bio-tree` became Staging/Demo; production is Eosoft's Supabase project. Since 2026-11-30 Staging is test data only and is not migrated (retired in V2-26c, with approval).
- Our tables must not collide with Eosoft's `public` tables (`profiles`, `sites`, `site_members`, …). Approved: ours live in schema `linktree` (helpers in `linktree_private`); see `data-model.md`.
- Tenancy: the 2026-11-26 company model (one company per user, roles `super_admin`/`owner`/`admin`/`editor`/`viewer`) was built and put on Staging, then superseded on 2026-11-30 by social-page ownership (below).
- Writers: this app only (confirmed 2026-11-30); external invalidation (V2-23) deferred.

### Product decisions 2026-12-05 (approved by the user; intentional, not regressions)

- Lá xanh: no stock cover photo. A Lá xanh cover header shows only the page's own uploaded cover (`profile.cover`); `public/img/sage-cover.webp` is deleted. Published pages lose the stock photo when they are next rendered (a deploy empties the page cache). No template or stored page version referenced the file (checked on staging 2026-12-05).
- Editor: no “Bỏ thay đổi” (revert to last save) button. Autosave plus undo/redo replace it.
- Bento: the featured row follows the page's button style like every other tile. “Đặc” keeps the accent gradient; “Kính”/“Viền” replace it.

### Decisions 2026-11-30 (approved by the user on 2026-11-30)

- Sign-in: Google only, gated by `public.is_active_app_user()` in the callback and on every dashboard request. Email/password, confirmation, password reset and username onboarding are removed.
- Public reads: `linktree_get_published_page` is granted to `service_role` only and called from server-only modules with the secret key; `anon` gets nothing in `linktree*`.
- Ownership: one Linktree per Eosoft social page. Users sign in with an active `public.allowed_emails` email, pick one of their assigned social pages (`public.user_social_page`, open assignment), and edit its Linktree. Access follows the page, not the person. Users with `admin`, `automation` or `superadmin` permission have full rights on every Linktree. `companies` and `company_members` are dropped. This replaces the company tenancy above. Details: `docs/v2-proposal/social-page-ownership.md`.
- Analytics: GA4 replaces our own tracking (`page_events`, `/api/v1/events`, `PageTracker`, `page_traffic`). There is one shared Eosoft property. gtag loads only after cookie consent. A pg_cron job and an Edge Function sync GA4 into daily tables, which the dashboard reads. The sync reuses EOS-SOFT's `GCP_SERVICE_ACCOUNT_KEY_ADSCONEX` (Viewer on the new property). Details: `docs/v2-proposal/ga4-analytics.md`.
- Database code location: migrations, RLS, database functions, Edge Functions and cron live in the EOS-SOFT repo, not here. The 15 LinkBio migrations are squashed into a new baseline there (V2-26a). Production runs on Eosoft's database. The current Staging project is test data only. See `AGENTS.md`.

## 11a. Dynamic page builder (decided 2026-11-30, `linktree-requirements-2026-11-30.md`, Sprint 10)

Replaces the template model in §7 once V2-53 lands. Until then the v1 shape (`template`, `layout` regions, `blocks`) stays in force.

- **Preset** = initial elements and layout, copied with new IDs when a page is created. It's never a constraint, and it can't be changed after creation in the MVP. 5 presets: Blank, Classic, Video-led, Shop Grid, Bento.
- **Style** = visual tokens only (background, colours, font, radius) as CSS variables. Changing it never touches elements, IDs or order. 3 styles, taken from today's `themeDefaults`.
- **Elements** = an ordered `elements[]` with one level of children in a collection. Top-level and collection child order drive rendering. Collections can arrange their children as a list, grid, carousel or showcase.
- Creation flow: name + slug → Style → Preset → editor. Both steps show a realistic preview from the shared renderer.
- Unchanged: one renderer for preview and public pages, Zod-validated allowlisted props, draft/published versions, per-page cache tags.

The JSON shape and the v1 → v2 conversion are in `data-model.md` → "v2 builder config". The contract below is V2-52. It's based on `src/lib/schemas/site.ts`, `src/templates/*/template.json`, `src/lib/renderer/{BioPage.tsx,blocks.ts}` and the template migrations as of 2026-11-30.

### 11a.1 Preset

- **Contents:** a v2 starter config with `elements[]` and `desktop` (`{ mode, columns }`, §11a.3), plus a suggested `styleId` that is used only for the preset-step preview. The Style the user picked in step 1 wins. A preset has no regions, allowlists, max counts or ranking.
- **Storage:** presets reuse the `linktree.templates` table. Each preset is one row: `key` = preset id, `default_config` = starter, `manifest` reduced to `{ id, name, description }`, `schema_version = 2`. Reasons:
  - `create_page` already copies `default_config` on the server, so a client can't inject a starter.
  - Read-active RLS lets the picker render the same rows it will copy.
  - `pages.template_id` (FK, not null) becomes the page's preset, which is immutable after creation (D4).
  - Presets are not kept in code. After V2-53, the 4 `template.json` files are input to the v1 converter only, as frozen copies.
- **Rows:**
  - `classic`, `shop-grid` and `bento` keep their keys.
  - `video-first` is renamed to `video-led`. The FK is by uuid, so pages follow the rename.
  - `blank` is added (`elements` = Profile + Social Links only).
- **Creation:** `create_page(p_template_key, p_slug)` keeps its signature, and the key is now the preset id. It copies the starter, sets `presetId`, and gives every element a fresh id (`el-` + 12 hex characters) in the same statement, keeping the order. Each page owns its copy, so editing one page never affects another. The same server action then calls `save_draft` once to set the chosen `styleId` and the entered name (`profile.title`). This is revision 2 of a draft, so it is harmless if it fails.
- **D4 in the database:** for v2 configs, `save_draft` never updates `pages.template_id`. It rejects a `presetId` that differs from the page's preset key. The v1 template picker in Design is removed (V2-56/61).

### 11a.2 Style

Styles are a code constant (`STYLES`) beside the v2 schema. The renderer needs them on every render, so they are not read from the database. Token names stay the v1 `ThemeSchema` names, so the conversion copies values and doesn't rename them.

| Token                          | v1 (`ThemeSchema` / manifest) | v2 validation                                                                                   | Set by a style | Page `style` override                        |
| ------------------------------ | ----------------------------- | ----------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------- |
| `bg`                           | any string                    | `#rrggbb`                                                                                       | yes            | yes                                          |
| `accent`                       | any string                    | `#rrggbb`                                                                                       | yes            | yes                                          |
| `ink`                          | `#rrggbb`                     | `#rrggbb` (renderer falls back to `#282828`, as today)                                          | bento only     | yes                                          |
| `font`                         | any string                    | enum `Sora`, `Manrope`, `Inter`, `DM Sans`, `Be Vietnam Pro` (the `FONTS` list in `design.tsx`) | yes            | yes                                          |
| `radius`                       | number or string              | integer 0–40 (the editor's range)                                                               | yes            | yes                                          |
| `button`                       | `pill`/`rounded`              | same                                                                                            | yes            | yes                                          |
| `look`                         | manifest `look`               | `default`/`cards`/`bento`                                                                       | yes            | yes (set by conversion, not shown in the UI) |
| `fontSize`, `spacing`, `width` | V2-06 steps                   | same enums                                                                                      | no             | yes: per-page tweaks                         |

- **Resolution:** the page renders with `STYLES[styleId]`, then the page's `style` keys on top. An element's own `styles` (`bg`, `accent`, `radius`) apply only to that element. Unknown or invalid keys are rejected on save. The converter drops them, so the style value applies.
- **Switching style:** `styleId` changes and the page's `style` overrides of style-owned tokens (`bg`…`look`) are cleared. The `fontSize`/`spacing`/`width` tweaks stay. Elements, ids, order and props are never touched.
- **The 3 styles** (values copied from `themeDefaults` + `look` of the source `template.json`):

| `styleId` | Name  | Source        | `bg`      | `accent`  | `ink`     | `font` | `radius` | `button`  | `look`    |
| --------- | ----- | ------------- | --------- | --------- | --------- | ------ | -------- | --------- | --------- |
| `light`   | Sáng  | `classic`     | `#F7F7F7` | `#CBD77E` | —         | Sora   | 28       | `pill`    | `cards`   |
| `dark`    | Tối   | `video-first` | `#282828` | `#CBD77E` | —         | Sora   | 24       | `pill`    | `default` |
| `bento`   | Bento | `bento`       | `#F3F4F6` | `#F26B1D` | `#0F3D4C` | Sora   | 22       | `rounded` | `bento`   |

`shop-grid` (`#F7F7F7`, `#E6CA9A`, Sora, 20, `rounded`, `default`) is not a 4th style. Its pages convert to `light` plus overrides (§11a.5).

### 11a.3 Template-only rendering concepts

| v1 concept                                                      | v2 home                                                                    | Why                                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `look: default/cards/bento`                                     | **Style** token `look`                                                     | It only changes how components are drawn (section cards, icon socials, floating bar, bento tiles), never content or order.                                                                                                                        |
| `desktop: center/split/grid`, `desktopColumns`                  | **Page** field `desktop: { mode, columns }`, initial value from the preset | It is layout, so changing the style must not move it. Not editable in the MVP UI.                                                                                                                                                                 |
| Region `variants` / `defaultVariant` (list, grid-2, carousel)   | **Element** `styles.layout`: `stack` / `list` / `grid` / `slide`           | Keeps the array flat: consecutive elements with the same `layout` form one group. `grid` = 2 columns on phones, `slide` = horizontal scroller, `list` = 1 column. `list` and `grid` use `desktop.columns` on desktop, `stack` is always 1 column. |
| Regions `hero`/`main`/`footer`, `allow`, `max`, `rank`, `label` | **Dropped** (D3)                                                           | Order is the array order. Anything a region used to hide converts to `visible: false`.                                                                                                                                                            |
| Bento "hero = featured row"                                     | **Element prop** `featured: true` (`button`, `card`)                       | Position no longer defines the role. Only the `bento` look draws it, the same as v1 (Classic ignored it).                                                                                                                                         |
| Auto category chips after `main`                                | **Element** `catalog`                                                      | Explicit and movable. The conversion inserts it where v1 drew it.                                                                                                                                                                                 |
| Floating bar and footer credit (cards/bento)                    | Stays `look` behaviour                                                     | Appearance only.                                                                                                                                                                                                                                  |

Desktop modes in a flat array: the _side run_ is the leading run of `profile`/`social-links` elements.

- `center`: the side run sits in the sticky left column and everything else goes on the right.
- `split`: the side run plus the next element sit in the left column.
- `grid`: one wide column.

If the side run is empty, every mode renders as one column. Multi-column layouts beyond this need the container schema from §10 (not in the MVP).

### 11a.4 Element types

| v1 source             | v2 type                              | Notes                                                                                                                                                                           |
| --------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profile` (header)    | `profile`                            | Renders the page-level `profile` (`data-model.md`). Max 1.                                                                                                                      |
| `profile.socials`     | `social-links`                       | Renders `profile.socials`. Max 1.                                                                                                                                               |
| `link`                | `button`                             | `text` (v1 `text`, else `title`), `url`, `featured`                                                                                                                             |
| `card`                | `card`                               | **Not in the proposed library, recommend adding it.** Every starter and every Bento tile uses it.                                                                               |
| `banner`              | `banner`                             | Same fields                                                                                                                                                                     |
| `video`               | `video`                              | Same fields (YouTube/TikTok embed only)                                                                                                                                         |
| `shop`                | `product-grid`                       | Catalog products, grouped by top-level category when categories exist (today's behaviour). Keeps `title`, `viewAll`, `navLabel`.                                                |
| `subscribe`           | `subscribe`                          | **Not in the proposed library, recommend keeping it.** It's in `BLOCK_SPECS`, the bento starter and the cards floating bar. It only opens the owner's form and stores no email. |
| (auto category chips) | `catalog`                            | Category links                                                                                                                                                                  |
| `hero-video`          | `video`, hidden                      | v1 draws nothing for this type, so it converts to `visible: false`. The content is kept.                                                                                        |
| `carousel`            | `carousel`, hidden                   | Same as `hero-video`. `items` are kept.                                                                                                                                         |
| `products`            | `product-grid`, hidden               | Same as `hero-video`.                                                                                                                                                           |
| `release`             | `card`, hidden                       | No target. Not editable in v1 and not drawn. Keep it as hidden content, never add it again.                                                                                     |
| `events`              | `carousel`, hidden                   | No target. Same as `release` (`items` are kept).                                                                                                                                |
| —                     | `text`, `image`, `divider`, `spacer` | New, no v1 source                                                                                                                                                               |
| unknown type          | dropped and logged                   | v1 skipped these too                                                                                                                                                            |

### 11a.5 Template → preset and style (V2-53 conversion)

| v1 `template`                                 | Exists today?                                                              | `presetId`  | `styleId` | Extra `style` written by the conversion                             | `desktop`                              |
| --------------------------------------------- | -------------------------------------------------------------------------- | ----------- | --------- | ------------------------------------------------------------------- | -------------------------------------- |
| `classic`                                     | `template.json` + DB row                                                   | `classic`   | `light`   | —                                                                   | `center`, 2                            |
| `video-first`                                 | `template.json` + DB row                                                   | `video-led` | `dark`    | —                                                                   | `split`, 2 (`center` if hero is empty) |
| `shop-grid`                                   | `template.json` + DB row                                                   | `shop-grid` | `light`   | `accent: #E6CA9A`, `radius: 20`, `button: rounded`, `look: default` | `grid`, 3                              |
| `bento`                                       | `template.json` + DB row                                                   | `bento`     | `bento`   | —                                                                   | `center`, 2                            |
| `fanpage-abc`, `tech-review`, `tiktok-beauty` | empty directories (`.gitkeep`), not in `src/templates/index.ts`, no DB row | `classic`   | `light`   | —                                                                   | `center`, 2                            |
| any other or missing value                    | —                                                                          | `classic`   | `light`   | —                                                                   | `center`, 2                            |

For the last two rows, v1 already renders unknown ids as Classic (`templates[site.template] ?? templates.classic`). `create_page`/`save_draft` reject keys with no row, so these ids can only exist in imported data. The 3 empty directories can be deleted.

## 12. Open decisions

- Whether the dashboard shares the public domain. (Decided 2026-11-30: public host is `lorelia.co`, apex canonical, `www` → 308 apex.)
- Vercel plan (Firewall rate limits). Nothing in the 2026-11-30 decisions depends on it.
- Whether Vercel's edge cache can serve a cached page without running the proxy (affects how fast a hidden page 404s; check in V2-24h).
- Template licensing and allowed font catalog.
- Builder questions that block V2-53: `data-model.md` → "v2 builder config" → "Open questions".

Decided 2026-11-30: consent (gtag loads only after "Đồng ý"; GPC/DNT count as refusal; one choice per domain for 12 months; legal review skipped by the user, recorded as a risk) and retention (GA4 14 months, our daily tables indefinitely). Publishing is on-demand, so there is no deployment trigger or deployment-ready provider.
