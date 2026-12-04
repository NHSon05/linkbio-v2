# LinkBio — API Contract (v1)

Access model and database objects: `data-model.md` (source of truth: EOS-SOFT migrations, V2-26a). Approved 2026-11-30: `v2-proposal/social-page-ownership.md`, `v2-proposal/ga4-analytics.md`. RPC names below are the baseline (`linktree_*`); the code switches to them in V2-24c.

## Conventions

Base `/api/v1`. JSON responses. Dashboard writes are Next.js Server Actions over Supabase RPCs; any REST route must honour the same request/response semantics and authorization.

- **Sign-in:** Supabase Auth in Eosoft's project, **Google only**. No email/password sign-up, confirmation, resend, password reset or username onboarding (V2-24g). The callback and the dashboard layout call `public.is_active_app_user()` on every request and sign out an inactive or non-allowlisted account.
- **Authorization:** every protected operation is checked at the database (RLS and RPCs), never by hidden UI. Never accept `ownerId`, roles or permissions from the browser.
  - **Access to a Linktree** = holder of its social page (`user_social_page.holding_end_at IS NULL`, social page `status = 'active'`) or elevated (`admin`, `automation`, `superadmin` in `public.users.permission`). Same rule for reads, writes, publish, rename, delete, media and analytics.
  - There are no roles inside LinkBio and no `403 FORBIDDEN` for "role too low". A page the caller cannot access answers 404.
- **Errors:** `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": {} } }`. RPCs raise PostgREST `PT4xx`; the server maps them:

  | Status | Code                    | When                                                                                         |
  | ------ | ----------------------- | -------------------------------------------------------------------------------------------- |
  | 400    | `VALIDATION_ERROR`      | Body fails Zod                                                                               |
  | 400    | `INVALID_SLUG`          | Slug fails the format rule                                                                   |
  | 401    | `UNAUTHENTICATED`       | No session (`PT401`)                                                                         |
  | 403    | `INACTIVE_USER`         | Signed in but not an active app user (`PT403`); the app signs the user out                   |
  | 404    | `PAGE_NOT_FOUND`        | Page missing, or the caller has no access (incl. a holder on a hidden page)                  |
  | 404    | `SOCIAL_PAGE_NOT_FOUND` | Create: social page missing, not active, or neither held by the caller nor caller elevated    |
  | 409    | `LINKTREE_EXISTS`       | Create: the social page already has a Linktree (unique `social_page_id`)                     |
  | 409    | `SLUG_TAKEN`            | Slug used by another page or held by another page's redirect (system-wide)                  |
  | 409    | `REVISION_CONFLICT`     | `expectedRevision` is stale (also between concurrent holders)                                |
  | 429    | `RATE_LIMITED`          | Slug check over the app's limit                                                              |
  | 5xx    | `INTERNAL_ERROR`        | Server or provider error; never expose database errors or stack traces                       |

## Endpoints

| Method | Path                                 | Auth       | Purpose                                                            |
| ------ | ------------------------------------ | ---------- | ------------------------------------------------------------------ |
| GET    | `/api/v1/templates`                  | active     | List active templates                                              |
| GET    | `/api/v1/social-pages`               | active     | Picker: caller's held social pages with their Linktree, if any      |
| GET    | `/api/v1/pages`                      | elevated   | All Linktrees with social page name and current holders            |
| POST   | `/api/v1/pages`                      | access     | Create the Linktree of a social page from a template               |
| GET    | `/api/v1/pages/{pageId}`             | access     | Read metadata + current draft                                      |
| PATCH  | `/api/v1/pages/{pageId}`             | access     | Rename slug; check collision                                       |
| DELETE | `/api/v1/pages/{pageId}`             | access     | Delete the Linktree (holders may delete, Q-SP2)                    |
| PUT    | `/api/v1/pages/{pageId}/draft`       | access     | Save validated config with revision precondition                   |
| POST   | `/api/v1/pages/{pageId}/publish`     | access     | Make reviewed revision live (on-demand)                            |
| GET    | `/api/v1/pages/{pageId}/deployments` | access     | Live revision and URL                                              |
| GET    | `/api/v1/pages/{pageId}/analytics`   | access     | Daily GA4 counts and click breakdown (see Analytics)               |
| POST   | `/api/v1/products/metadata`          | active     | Preview a product's title and image from a public HTTP(S) URL      |

"active" = active app user; "access" = holder or elevated, otherwise 404. Removed: `POST /api/v1/events` (GA4 replaces it) and `POST /api/internal/deployments/callback` (no `deployments` table; publishing is on-demand).

## Examples

### Product metadata

`POST /api/v1/products/metadata` accepts `{ "url": "https://store.example/products/hat" }` and returns `{ "data": { "title": "Hat", "image": "https://store.example/hat.jpg" } }`. Either field may be absent if the provider does not expose it. The dashboard suggests these values before saving the product to the draft and keeps the submitted URL.

The lookup reads public Open Graph metadata and can fall back to Shopify's Ajax Product API. For Shopee Vietnam, set `LINKTREE_SHOPEE_AFFILIATE_APP_ID` and `LINKTREE_SHOPEE_AFFILIATE_SECRET` on the server to enable the official Affiliate Open API fallback for eligible products. If fields are still missing, the product URL can suggest a title from its slug and an image from its `image_ids` parameter when present. Short links must redirect to a recognizable product URL. The fields remain editable.

### Create page

`POST /api/v1/pages`

```json
{ "socialPageId": "<uuid>", "templateKey": "classic", "slug": "tech-review" }
```

201:

```json
{
  "data": {
    "id": "<uuid>",
    "socialPageId": "<uuid>",
    "slug": "tech-review",
    "status": "draft",
    "draftRevision": 1
  }
}
```

Errors: 404 `SOCIAL_PAGE_NOT_FOUND`, 409 `LINKTREE_EXISTS`, 409 `SLUG_TAKEN` (slugs are unique system-wide), 400 `INVALID_SLUG`.

### Save draft

`PUT /api/v1/pages/{pageId}/draft`

```json
{
  "expectedRevision": 1,
  "config": {
    "schemaVersion": 1,
    "template": "classic",
    "theme": {},
    "layout": {},
    "profile": { "title": "Son", "socials": [] },
    "blocks": []
  }
}
```

200: `{ "data": { "revision": 2, "savedAt": "2026-11-24T00:00:00Z" } }`.
409 `REVISION_CONFLICT` if stale. `config` shown is schematic; real request must pass the versioned Zod schema.

### Publish

`POST /api/v1/pages/{pageId}/publish`

```json
{ "expectedRevision": 2 }
```

Implemented as the `publishPage(pageId, expectedRevision)` server action over `linktree_publish_page()`. It returns `{ revision }` once the page is live (seconds); there is no deployment queue. Errors: 404 `PAGE_NOT_FOUND`, 409 `REVISION_CONFLICT`. Elevated users may publish a hidden page; it stays invisible until its social page is active again.

### Deployment status

`GET /api/v1/pages/{pageId}/deployments`

```json
{
  "data": {
    "status": "ready",
    "liveRevision": 2,
    "url": "https://lorelia.co/tech-review"
  }
}
```

### Analytics

`GET /api/v1/pages/{pageId}/analytics?from=2026-11-01&to=2026-11-30`, implemented over SECURITY INVOKER RPCs reading the GA4 daily tables under RLS. The app never calls GA4 live.

- `linktree_page_analytics(p_from date, p_to date, p_page_id uuid default null)` → rows `(date, page_id, views, clicks, fetched_at)` for accessible pages; zero days filled in for synced dates; range at most 90 days.
- `linktree_page_click_breakdown(p_page_id, p_from, p_to)` → top `(kind, key, count)` (`product:<id>`, `link:<id>`, `social:<type>`, `<source>/<medium>`); 0 rows without access.
- Response includes the newest `fetched_at`. The dashboard shows "Dữ liệu GA chưa cập nhật" when it is older than 9 hours, and the coverage note (no visitors who rejected cookies or block ads; may lag 1–2 days). Sync errors are never shown in detail.
- Ex-holders lose analytics with page access.

## JSON config contract

Source of truth: `src/lib/schemas/site.ts` (D-01). Stored shape is `PageConfigSchema`:

- `schemaVersion: 1`
- `template: string` — template key (`classic`, `video-first`, `shop-grid`)
- `theme: {bg?, accent?, font?, radius?, button?: "pill" | "rounded"}` — empty = template default
- `layout: {hero?, main?, footer?}` — each `{blocks: blockId[], variant?: "list" | "grid-2" | "carousel", rank?}`
- `profile: {title, subtitle?, about?, avatar?, cover?, socials: {type, url}[]}`
- `blocks: Array<{id, type, title?, text?, url?, thumbnail?, items?, pinned?, hidden?, score?, ...}>` — `type` from `BLOCK_TYPES`; unknown types are skipped by the renderer
- `catalog?: {products: Product[], collections: {id, name, items: productId[]}[]}`
- `nav?`, `source?: {platform, pageId}`

Template manifests decide which block types each region accepts. Values are constrained by Zod; no arbitrary CSS/HTML and only `http(s)` product URLs. `pageId`, `ownerId`, `slug` stay outside the stored config as database metadata; the dashboard adds `slug` (the global slug, since V2-12b) when it reads a page (`SiteSchema`).

## Internal publishing protocol

On-demand (2026-11-25). `linktree_publish_page` sets `desired_version_id` and `live_version_id` to the reviewed immutable version in one locked transaction.

Pages live at `/{slug}`, `/{slug}/{category}`, `/{slug}/{category}/{subcategory}` on `https://lorelia.co` (apex canonical; `www` → 308 apex):

- **Public reads:** `linktree_get_published_page(p_path)` returns `(page_id, config, redirect_to)`. It is granted to **`service_role` only** and called from server-only modules (`getPublishedPage`, the proxy lookup) with the server-only secret key (`SUPABASE_SECRET_KEY`). `anon` has no grant; nothing changes in the browser.
  - `/{slug}` of a live page returns `config`.
  - An old address returns `redirect_to = '/{slug}'`. Old addresses are `/{oldslug}` after a rename, or `/{username}/{slug}` from before V2-12b.
  - A live page wins over a redirect.
  - **Hidden pages:** no row, for both the page and its redirects, when the social page's `status <> 'active'`.
- **Proxy responses:** 308 for a redirect, 404 for anything else. The proxy lookup is uncached, so hiding takes effect on the next request.
- **Cache tags:** every cached lookup carries `path:{path}`, plus `page:{page_id}` when the lookup found a page.
  - publish: `updateTag(page:{id})` and `updateTag(path:/{slug})`
  - rename: `updateTag(page:{id})` and `updateTag(path:/{new})`
  - delete: `updateTag(page:{id})`
- **RPCs (schema `linktree`):**

  | RPC                                                                         | Who                    | Errors / result                                                                                       |
  | --------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
  | `linktree_create_page(p_social_page_id, p_template_key, p_slug)`            | holder; elevated for any active social page | 404 `SOCIAL_PAGE_NOT_FOUND`, 409 `LINKTREE_EXISTS`, 409 `SLUG_TAKEN`, 400 `INVALID_SLUG` |
  | `linktree_save_draft`, `linktree_publish_page`, `linktree_rename_page`, `linktree_delete_page` | access (elevated also on hidden pages) | 401, 403 `INACTIVE_USER`, 404 `PAGE_NOT_FOUND`, 409 `SLUG_TAKEN` / `REVISION_CONFLICT`, 400 `INVALID_SLUG` |
  | `linktree_slug_available(slug)`                                             | active; rate-limited by the app | `available`, `invalid`, `reserved` or `taken`                                                 |
  | `linktree_my_social_pages()`                                                | active                 | `social_page_id, fullname, platform_type, page_id, slug, status, is_live, niche, niche_label, niche_color, activity_at` for held pages, newest `activity_at` first (EOS-SOFT `20261130210000`) |
  | `linktree_all_linktrees()`                                                  | elevated (0 rows otherwise) | every social page with its Linktree (if any) and current holders; ends with `activity_at`, newest first |
  | `linktree_page_analytics`, `linktree_page_click_breakdown`                  | access                 | see Analytics                                                                                         |
  | `linktree_get_published_page(p_path)`                                       | `service_role` only    | see Public reads                                                                                      |
  | `linktree_analytics_claim_day`, `_release_day`, `_replace_day`, `_record_failure` | `service_role` only (EOS-SOFT edge function `linktree-ga4-sync`) | not callable by `authenticated` or `anon`                    |

- **Deep link (V2-22a):** `/admin/social-pages/{socialPageId}` opens the editor or the create form; 404 without access.

## Contract tests

Unauthenticated and inactive-user rejection; holder vs ex-holder vs non-holder; concurrent holders; elevated access to every page; hidden page (holder denied, public 404 for slug and old redirects, restored unchanged); hard-delete cascade; duplicate social page (`LINKTREE_EXISTS`); duplicate or reserved slug; invalid config; revision conflict; unsafe URL; no `anon` privilege in `linktree*`; analytics 0 rows without access; idempotent `linktree_analytics_replace_day`. Database cases run in EOS-SOFT (`supabase/tests/linktree_access_test.sql`).
