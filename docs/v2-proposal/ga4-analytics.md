# Proposal: Google Analytics 4 replaces LinkBio's own analytics (2026-11-30, rev. 2)

Status: **PROPOSAL**. It needs approval before code or migrations.

Revision 2: all database objects, the edge function and the cron job live in the EOS-SOFT repo and run on Eosoft's shared database. They are part of the squashed baseline (**V2-26a**). That baseline never contains `page_events`, so nothing is dropped.

Facts about GA4, the Google APIs, Supabase cron and Vercel come from memory, not from documentation (no web access), and are marked _(unverified)_. Check them during implementation.

Companion document: `social-page-ownership.md`. Its access rule ("holder of the social page, or `admin`/`automation`/`superadmin`, with full rights") applies to every analytics read here.

## 0. Decisions from the user (2026-11-30)

1. **Replace** LinkBio's own analytics entirely: `linktree.page_events`, `/api/v1/events`, `PageTracker`, `record_page_event`, `page_traffic`, and the event use of the in-memory limiter.
2. Use **one shared GA4 property** owned by Eosoft (a new LinkBio property). The measurement ID comes from an env var.
3. The numbers are shown **inside the LinkBio dashboard**. A **scheduled sync** pulls GA4 Data API reports and stores them **daily in our database**, the same way EOS-SOFT does. The dashboard reads our table under RLS and never calls GA4 live.
4. Public Linktree pages show a **cookie consent banner**. GA4 sets no cookies and sends no identifiable hits before consent.
5. Database work goes in EOS-SOFT (`supabase/migrations/`, `supabase/functions/`, pg_cron jobs as migrations), following its conventions. Every name in a shared namespace carries a `linktree` prefix.
6. The sync **reuses EOS-SOFT's service account** (`GCP_SERVICE_ACCOUNT_KEY_ADSCONEX`). Its `client_email` gets the **Viewer** role on the new property. Our property ID lives in its own variable, `LINKTREE_GA4_PROPERTY_ID`. The alternative is a separate least-privilege service account (§7.3).

## 1. Current state (verified in this repo)

- Tracking:
  - `src/lib/publishing/PageTracker.tsx` sends a `view` once per tab and a `click` for every `a[data-block-id]`, using `sendBeacon` to `/api/v1/events`.
  - It is mounted in `src/app/(public)/[slug]/page.tsx:30` and `src/lib/publishing/CatalogPage.tsx:34`.
- Ingestion:
  - `src/app/api/v1/events/route.ts` checks Zod input, the origin, and a per-IP in-memory limit (`createRateLimiter(60, 60_000)`), then calls `record_page_event` with the secret key.
  - It stores no IP addresses or cookies.
  - `src/proxy.ts:17` skips the auth check for this path.
- Reads: `page_traffic` is called from `src/lib/pages.ts:111`. Day handling is in `src/lib/analytics.ts`.
- Renderer: `MaybeLink` puts `data-block-id` on every outbound link (`src/lib/renderer/BioPage.tsx:569-576`). Links open in a new tab (`target="_blank"`). Video embeds come from `www.youtube-nocookie.com` and `www.tiktok.com` (`src/lib/renderer/blocks.ts:159-162`). Fonts are self-hosted with `next/font` (`src/app/layout.tsx:3`).
- Editor preview: `src/components/dashboard/workspace/preview.tsx:94` renders `BioPage` **directly in the dashboard DOM, not in an iframe**. The tracker lives in the public route wrappers, not in `BioPage`, so the preview never loads it today.
  - This is already a gap against `.claude/rules/security.md` §7 ("sandboxed iframes when rendering untrusted previews"), separate from this proposal.
- **No security headers are set at all.** `next.config.ts` has no `headers()`, and `src/proxy.ts` adds none.
- `createRateLimiter` is also used by `checkSlug` (`src/app/(dashboard)/actions.ts:255`), so `src/lib/rate-limit.ts` stays.
- No `vercel.json` exists, so there is no cron today.
- Next 16.4.6, React 19.3.0 (`package.json`). `node_modules` was not installed, so I could not read the local Next docs on CSP (see §4).

## 2. Event design

| GA4 event                                                     | When                                                                                                                                                                                     | Event parameters (all event-scoped custom dimensions)                                                                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page_view` (sent by us; `send_page_view: false` in config _(unverified option name)_) | First render of `/{slug}`, `/{slug}/{category}`, `/{slug}/{category}/{subcategory}`, and every client-side navigation between them (Next client navigation does not reload the page) | `lt_page_id` (uuid), `lt_slug`, `lt_view` (`root`/`category`/`subcategory`), `lt_category` (slug path, optional)                                                             |
| `linktree_click`                                              | Click or middle-click (`click` + `auxclick`, as today) on `a[data-block-id]`                                                                                                              | `lt_page_id`, `lt_slug`, `lt_block_id`, `lt_block_type` (`link`/`card`/`banner`/`social`/`product`/`shop`), `lt_link_domain` (hostname only, never the full affiliate URL) |

- **Key on page id, not slug.** The sync groups by `lt_page_id`, so a rename never splits or merges history. `lt_slug` is sent only to make GA4's own UI readable.
- **`social_page_id` is not sent to Google.** It is an internal Eosoft id. The sync maps `page_id → social_page_id` through `linktree.pages` when it is needed.
- **Renderer change:** links get `data-track-type="<block type>"` next to `data-block-id`, and snapshots are updated. `getPublishedPage` already reads `page_id` (`src/lib/publishing/published.ts:45`) and returns it with the site, so the tracker gets the id as a prop. The cached HTML is the same for every visitor.
- **Outbound clicks still fire:** links open in a new tab, so the page is not unloaded. Click events are also sent with beacon transport (`transport_type: 'beacon'` _(unverified)_). Same-tab internal category links are ordinary client navigations, so their `page_view` is sent on route change.
- Turn off GA4 Enhanced Measurement "outbound clicks" and "page changes based on browser history" for this stream _(unverified setting names)_, so nothing is counted twice.
- **No personal data:** no user ids, no `user_properties`, no full URLs with query strings in custom parameters. Google signals and ad personalization are off (`allow_google_signals: false`, `allow_ad_personalization_signals: false` _(unverified)_).
- Tests and dev: no tracker when `NEXT_PUBLIC_GA4_MEASUREMENT_ID` is unset or `navigator.webdriver` is true (as `PageTracker` does today).

## 3. Loading gtag, consent and caching

### 3.1 Where gtag may run

- It runs only in the public route wrappers (`(public)/[slug]/…` pages and `CatalogPage`), inside one client component, `<Analytics pageId slug view />`, together with `<ConsentBanner />`.
- It **never** runs in `BioPage`, so the dashboard, the editor preview and the template gallery cannot load it.
- Guards:
  1. a Vitest test checks that `BioPage` markup contains no `googletagmanager`;
  2. the dashboard CSP (§4) does not allow Google domains, so an accidental load is blocked;
  3. an E2E test asserts that the editor makes no request to Google hosts.

### 3.2 Consent: options compared

| Option                                                                                                                                                                  | Network before consent                                                                                  | Modelled data                                    | Complexity                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| A. Consent Mode v2: load gtag at once with `gtag('consent','default',{analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'})` _(unverified keys)_ | gtag.js is downloaded and cookieless pings go to Google (IP address and user agent reach Google) _(unverified behaviour)_ | Google may model denied users _(unverified)_      | Medium                                       |
| **B. Do not load gtag until "Đồng ý"** (recommended)                                                                                                                    | None. No Google request before consent.                                                                 | None: rejected visitors are simply not counted   | Low: one dynamic `<script>` insertion        |

**Recommendation: B.** It is the strictest reading of "no identifiable hits before consent", easy to test (no request to Google hosts before the click), and not affected by how Consent Mode treats pings. When consent is given, set consent to granted for `analytics_storage` only (ads remain denied), then `config`.

### 3.3 Banner and stored choice

- **Privacy signals (GA-Q2, answered 2026-11-30):** if `navigator.globalPrivacyControl === true` or `navigator.doNotTrack === "1"`, treat the visitor as having chosen "Từ chối". The banner is not shown, GA is never loaded, and the footer link still lets the visitor opt in.
- **Copy (draft, Vietnamese; the user skipped legal review, GA-Q1):**
  - Text: "Trang này dùng cookie của Google Analytics để đếm lượt xem và lượt nhấn. Chúng tôi chỉ bật khi bạn đồng ý."
  - Buttons: **"Đồng ý"** and **"Từ chối"**, the same size, style and order weight (no "accept" emphasis).
  - Link: "Chính sách quyền riêng tư".
- **Form:**
  - a fixed bottom bar with `role="region"` and `aria-label="Cài đặt cookie"`, keyboard reachable;
  - it does not block reading and does not cause layout shift;
  - it is hidden until mount, so server markup is the same for everyone and nothing mismatches on hydration.
- **Storage:** `localStorage` key `lt_consent` = `{ v: 1, analytics: "granted" | "denied", at: ISO }`.
  - It is first-party and scoped to the public origin `https://lorelia.co`, so one choice covers every Linktree on that domain (GA-Q3, answered 2026-11-30: one consent per domain, 12 months).
  - The server never reads it. A cookie would be sent with every request and invite per-visitor rendering.
  - It expires after **12 months** (re-ask). Bumping `v` re-asks everyone when the policy changes.
  - If storage is blocked, the visitor is asked on every visit and GA is never loaded without a click.
- **Change later:** a footer link "Cài đặt cookie" in the public wrapper (outside `BioPage`) reopens the banner.
  - Withdrawing consent stops further hits, deletes the `_ga*` cookies for the domain and reloads the page _(unverified cookie names)_.
- **Privacy page:** a new top-level route (e.g. `/quyen-rieng-tu`). Its name must be added to EOS-SOFT's `linktree_reserved_names()`, which per Q-SP12 is the only copy of the list, through a new EOS-SOFT migration deployed **before** the route ships. Nothing checks this automatically (see the drift risk in `social-page-ownership.md` §6). The content is written by us; the user skipped legal review (GA-Q1).
- **Caching:**
  - `getPublishedPage` stays `'use cache'` with `cacheLife("max")` and `page:`/`path:` tags.
  - The banner and tracker are client components fed only by cached props (`pageId`, `slug`, `view`).
  - No server code on public routes reads consent or GA cookies, so per-page caching is unchanged.
- **Data completeness:** visitors who reject or ignore the banner are not counted, and ad blockers also drop hits. The dashboard shows this note next to every chart: "Số liệu từ Google Analytics, không gồm khách từ chối cookie hoặc chặn quảng cáo; cập nhật lúc {fetched_at}, có thể chậm 1–2 ngày."

## 4. Security headers (none exist today)

- **Where:** static headers go in `next.config.ts` `headers()` for all routes. The CSP is set in `src/proxy.ts`, which already tells public pages from app routes (`publicPagePath`, `isStrayPublicPath`). Two policies are needed:

| Header                      | Value                                                                                                                                                                                                                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `X-Content-Type-Options`    | `nosniff`                                                                                                                                                                                                                                             |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`                                                                                                                                                                                                                     |
| `Permissions-Policy`        | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()`                                                                                                                                                                    |
| `Strict-Transport-Security` | `max-age=63072000`, production HTTPS only. Add `includeSubDomains` (and later `preload`) only after confirming that every `*.lorelia.co` subdomain serves HTTPS.                                                                                      |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                                                                                                                                                        |
| CSP, **public pages**       | `default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-src https://www.youtube-nocookie.com https://www.tiktok.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` (Google host list _(unverified)_) |
| CSP, **dashboard and auth** | Same as the public CSP without any Google host. `connect-src 'self' https://<supabase-project>.supabase.co` (verify which browser calls exist). `frame-ancestors 'none'`.                                                                              |

Notes:

- **`'unsafe-inline'` in `script-src` (approved by the user, 2026-11-30):** App Router pages include inline scripts (RSC payload). A nonce-based CSP needs a per-request nonce, which forces dynamic rendering and defeats `'use cache'` per page _(unverified for Next 16 with `cacheComponents`; read `node_modules/next/dist/docs` CSP guide before implementing)_. Hashes cannot work because the inline payload differs per page.
  - What protects against XSS: React escaping, no user HTML/JS/CSS, `safeUrl`, and `object-src`/`base-uri`/`form-action` locked down.
  - Revisit if Next documents a cache-compatible nonce.
- `img-src https:` is needed because users may enter any https image URL (`safeUrl`). Restricting it to the Storage host would break existing pages.
- `style-src 'unsafe-inline'` is needed because `BioPage` sets theme CSS variables in `style` attributes.
- `frame-ancestors 'none'` everywhere: nothing embeds Linktrees in an iframe (GA-Q8, answered 2026-11-30).
- **Domain (GA-Q5, answered 2026-11-30):** the public production domain is `lorelia.co`.
  - Canonical host is the apex `lorelia.co`; `www.lorelia.co` permanently redirects (308) to the apex with the path and query kept. Configure this on the Vercel domain, not in app code.
  - Canonical URLs and metadata use the apex.
  - `LINKTREE_GA4_HOSTNAMES = lorelia.co`. `www` hits cannot occur after the redirect, so it is left out.

## 5. Daily sync

### 5.1 Scheduler: pg_cron + Edge Function in EOS-SOFT

Option A from rev. 1 is now the only fit: the database, the vault, the cron jobs and the reused key all live in Eosoft's project. Vercel Cron (old option B) would need a second copy of the key and is dropped.

- **Code location:**
  - the edge function is `supabase/functions/linktree-ga4-sync/` in **EOS-SOFT**;
  - its schedule and SQL are in an EOS-SOFT migration (`…_linktree_analytics.sql`, part of V2-26a);
  - it is documented in EOS-SOFT's `AGENTS.md` "Supabase Edge Functions" list, as that file does for its other functions (`AGENTS.md:114-155`).
- **Approval:**
  - LinkBio's `AGENTS.md:34` asks for approval before adding a dedicated worker, and this is one;
  - deploying into Eosoft's project (`supabase functions deploy linktree-ga4-sync`) is an infrastructure action that needs authorization.
- **Names:** edge function `linktree-ga4-sync`, cron job `linktree-ga4-sync-3h`, SQL objects in `linktree` / `linktree_private` with `linktree_` names.
- **Approved by Eosoft (GA-Q6, 2026-11-30):** deploy the function, the cron job and the shared GA client in `_shared/` in Eosoft's project.

### 5.2 Flow, adapted from EOS-SOFT (sources cited)

1. **Cron (GA-Q7, answered 2026-11-30: every 3 hours):** `cron.schedule('linktree-ga4-sync-3h', '17 */3 * * *', 'select linktree_private.linktree_trigger_ga4_sync()')`. That is 8 runs a day, at :17 past 00, 03, …, 21 UTC (cron runs in UTC _(unverified for this project)_). EOS-SOFT's GA sync runs every 15 minutes (`supabase/migrations/20261010110100_schedule_autoprocess_blog_analytics_daily.sql:43`).
2. **Trigger function** `linktree_private.linktree_trigger_ga4_sync()`:
   - picks the dates: today, today−1 and today−2 in `Asia/Ho_Chi_Minh`, plus at most 2 older dates within the last 30 days that have no `fetched_at`;
   - the re-pull window stays at 3 days: each late-arriving day is still fetched about 16 more times. Backfill of 2 dates per run fills 30 days in under 2 days;
   - a day's final numbers are fixed by its last re-pull at about D+2, 21:17 UTC;
   - this is the same scheme as `20261010110100_…:18-29`;
   - for each date it calls **`public.invoke_edge_function('linktree-ga4-sync', jsonb_build_object('date', d))`**. That shared EOS-SOFT helper reads the vault secrets `project_url` and `service_role_key` and calls `net.http_post` (`20261121100000_fail_stuck_threads_jobs.sql:14-52`, service_role only), so there is no hard-coded project URL and no new vault code.
   - Its timeout is 55 s (`:44`). One date takes one GA batch, so that is enough _(confirm on the first run)_.
   - Our trigger revokes `PUBLIC, anon, authenticated`. Execute goes to `service_role` and `postgres`, the same pattern as `trigger_notify_threads_job_timeouts` (`:174-175`).
3. **Edge Function:**
   - rejects any caller that is not service role (pattern of `sync-autoprocess-blog-analytics/service-role-token.ts`);
   - claims the day lease (`linktree.linktree_analytics_claim_day(date, holder)`);
   - runs one `batchRunReports` with 3 requests (at most 5 per batch: `google-analytics.ts:155`);
   - validates the response (port `validate-google-analytics-reports.ts`, including the expected time zone);
   - calls `linktree.linktree_analytics_replace_day(...)` and releases the lease in `finally`;
   - reuses EOS-SOFT's code where it is shared (e.g. move the GA client into `supabase/functions/_shared/` instead of copying it; EOS-SOFT decides).
   - On failure it records only a fixed error category, never the provider's body (as `daily-sync.ts:51-53`).
   - Authentication is ported from `google-analytics.ts`: an RS256 JWT signed with WebCrypto, scope `analytics.readonly`, token cached until 60 s before expiry, `analyticsdata.googleapis.com/v1beta`, up to 5 attempts with backoff that honours `Retry-After` on 429/5xx.

### 5.3 Reports (one batch per date)

All three are filtered on `hostName` ∈ `LINKTREE_GA4_HOSTNAMES` and on `customEvent:lt_page_id` not empty, so other streams or test hosts never mix in _(unverified dimension API names)_.

| #   | Dimensions                                                             | Metric       | Filter                       |
| --- | ---------------------------------------------------------------------- | ------------ | ---------------------------- |
| R1  | `customEvent:lt_page_id`                                               | `eventCount` | `eventName = page_view`      |
| R2  | `customEvent:lt_page_id`, `customEvent:lt_block_type`, `customEvent:lt_block_id` | `eventCount` | `eventName = linktree_click` |
| R3  | `customEvent:lt_page_id`, `sessionSource`, `sessionMedium`             | `eventCount` | `eventName = page_view`      |

- Rows are paginated (`limit`/`offset`).
- Only additive counts are stored. Unique users per day do not add up to unique users per range (EOS-SOFT notes the same in `20261010110000_…:24-25`).
- R3 combines session-scoped dimensions with an event-scoped custom dimension. If GA4 rejects that combination _(unverified)_, drop R3 and keep sources out of scope.

### 5.4 Tables (EOS-SOFT baseline file `…_linktree_analytics.sql`, schema `linktree`)

RLS is enabled on every table. Every policy has the `(SELECT public.is_active_app_user())` floor and is `TO authenticated`, per EOS-SOFT `AGENTS.md:432`. `anon` gets no grant.

```text
page_analytics_daily
  date date, page_id uuid → pages(id) on delete cascade,
  views bigint ≥ 0, clicks bigint ≥ 0,
  property_id text, time_zone text, fetched_at timestamptz,
  primary key (date, page_id)

page_analytics_daily_breakdown              -- child table, not jsonb: ranking needs SQL sums per product
  date, page_id, kind text check (kind in ('block','source')),
  key text  -- 'product:<id>', 'link:<id>', 'social:<type>' … or '<source>/<medium>'
  count bigint ≥ 0,
  primary key (date, page_id, kind, key),
  foreign key (date, page_id) → page_analytics_daily on delete cascade
  -- at most 50 source keys per page and day; the rest fold into '(other)'

page_analytics_sync_state
  date date primary key, holder text, locked_until timestamptz,
  fetched_at timestamptz, row_count int, last_error text (fixed categories), updated_at
```

- **Zero rows are not stored.** A date with `fetched_at` and no row means zero, the rule EOS-SOFT adopted in `20261119170000_prune_zero_activity_blog_analytics_daily.sql`.
- **Idempotent writes:** `linktree_analytics_replace_day(date, holder, rows jsonb, breakdown jsonb, fetched_at, property_id, time_zone)`:
  - checks that the lease is still held (`for update`);
  - deletes that date and inserts the new rows in one transaction;
  - keeps only `page_id`s present in `linktree.pages`, which drops deleted pages and ids from preview or local builds;
  - updates `sync_state`.
  - Re-running a date gives the same result.
- **Functions** `linktree_analytics_claim_day`, `_release_day`, `_replace_day` and `_record_failure` live in `linktree` because the Edge Function calls them through PostgREST.
  - They are SECURITY INVOKER (service role bypasses RLS).
  - `revoke execute … from public, anon, authenticated` and `grant … to service_role`.
  - No new SECURITY DEFINER. EOS-SOFT used DEFINER plus a role check; that is not needed here.
- **Lease:** 20 minutes, renewed by the same holder (`20261010110000_…:49-62`).

### 5.5 Dashboard read path

RLS on `page_analytics_daily` and `_breakdown`:

```sql
for select to authenticated using (
  (select public.is_active_app_user())
  and exists (select 1 from linktree.pages p where p.id = page_id))
```

The pages RLS inside the subquery applies the ownership rule (holder or elevated). `page_analytics_sync_state` can be read by active users only (floor only). It holds coverage data only. Anon has no access. Clients have no write access.

RPCs (SECURITY INVOKER):

- `linktree.linktree_page_analytics(p_from date, p_to date, p_page_id uuid default null)` returns daily `views`/`clicks` per accessible page, with zero days filled in for synced dates, plus `fetched_at`. The range is capped at 90 days, as `page_traffic` is today.
- `linktree.linktree_page_click_breakdown(p_page_id, p_from, p_to)` returns the top blocks and products. It returns 0 rows for pages the caller cannot access.

Other behaviour:

- **No cross-user cache:** results depend on the caller, the queries read small aggregate rows, and there is no live GA4 call, so no report cache is needed.
- **Staleness:** if the newest `fetched_at` is older than 9 hours (three missed runs), the dashboard shows "Dữ liệu GA chưa cập nhật". Sync errors are never shown in detail to users.
- **Ex-holders** lose analytics together with page access, by design (access follows the page).

### 5.6 Limits and latency

- **Quota:** the GA4 Data API has per-property token quotas (about 200k per day, 40k per hour and 10 concurrent requests for a standard property) and per-GCP-project limits _(all unverified)_.
  - Our load: 8 runs × about 3–5 dates × one batch of 3 requests is at most about 40 batches a day, which is small.
  - The property is ours, but the **reused service account's GCP project is shared with EOS-SOFT's syncs**, so a project-level quota is shared too _(unverified)_. The first runs should log `returnPropertyQuota` _(unverified)_.
- **Latency:** GA4 data for a day can keep changing for 24–48 hours _(unverified)_. The 3-day re-pull covers that. The dashboard says so.
- **Cardinality:** `lt_page_id` has high cardinality, so GA4's own UI may group values into "(other)" _(unverified)_. Data API queries per day filtered on our events are expected to return exact rows; this must be checked against a real property.
- **Time zone:** the property must be set to `Asia/Ho_Chi_Minh`, and the sync rejects a response with another time zone (as EOS-SOFT's validator does).

## 6. GA4 setup (Eosoft owner; devops checklist)

1. Create the LinkBio GA4 property in Eosoft's account: time zone `Asia/Ho_Chi_Minh`, currency VND.
2. Add a Web data stream for `https://lorelia.co`, then copy its measurement ID into `NEXT_PUBLIC_GA4_MEASUREMENT_ID`, **production env only**. Preview deployments have no GA: the variable is unset there (GA-Q4, answered 2026-11-30).
3. In the stream's Enhanced Measurement, turn off outbound clicks and history-based page views; keep scroll off.
4. Admin → Custom definitions → **Create custom dimension**, scope **Event**, one per parameter: `lt_page_id`, `lt_slug`, `lt_view`, `lt_category`, `lt_block_id`, `lt_block_type`, `lt_link_domain`.
   - That is 7 of the roughly 50 event-scoped dimensions allowed _(unverified)_.
   - Dimensions count only from registration onward, not retroactively _(unverified)_, so register them **before** go-live.
5. Data retention: **14 months** in GA4. Our daily tables are kept indefinitely (GA-Q9, answered 2026-11-30). A page's rows still go when the page is deleted (cascade).
6. Google signals off; no Ads links.
7. Property access management: add the `client_email` of the `GCP_SERVICE_ACCOUNT_KEY_ADSCONEX` service account as **Viewer**. The Data API is already enabled in its GCP project (used by EOS-SOFT).

## 7. Configuration and secrets

### 7.1 Variables

| Name                                       | Where                                                                     | Secret? | Notes                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_GA4_MEASUREMENT_ID`           | Vercel env per environment                                                | No      | Public by nature (it ends up in the HTML). Unset means no tracker.                        |
| `GCP_SERVICE_ACCOUNT_KEY_ADSCONEX`         | Edge Function secrets, Eosoft project (already exists, project-wide)      | **Yes** | Reused. Never `NEXT_PUBLIC_`, never in either repo, migrations or logs. No second copy anywhere. |
| `LINKTREE_GA4_PROPERTY_ID`                 | Edge Function secret (`supabase secrets set`), Eosoft project             | No      | Does not collide with EOS-SOFT's `GOOGLE_ANALYTICS_PROPERTY_ID`. Listed in EOS-SOFT `.env.example` (reference only, per its `AGENTS.md:350`). |
| `LINKTREE_GA4_HOSTNAMES`                   | Edge Function secret, Eosoft project                                      | No      | Comma-separated public hosts for the report filter.                                       |
| Vault `project_url`, `service_role_key`    | `vault`, Eosoft project (already exist)                                   | **Yes** | Read only by `public.invoke_edge_function` (§5.2). Nothing new to create.                  |

### 7.2 Rules

- The service-account JSON is read only inside the Edge Function.
- The Next.js app never holds it and never calls the Data API.

### 7.3 Alternative: separate least-privilege service account

Create a dedicated service account in Eosoft's GCP project and grant it Viewer on the LinkBio property only.

- Trade-off: one more key to rotate, against a smaller blast radius.
- With the reused account, a bug or a leak of the function could read EOS-SOFT's other properties, because the code chooses the property ID. Our function only ever uses `LINKTREE_GA4_PROPERTY_ID`, and a test asserts this.

## 8. Rollout and removals

- **Database:**
  - the GA4 tables, functions, RPCs, RLS, the trigger and `cron.schedule` are part of the EOS-SOFT baseline (V2-26a, file `…_linktree_analytics.sql`);
  - the edge function is `supabase/functions/linktree-ga4-sync/` in EOS-SOFT, with `deno test` files beside it, as `sync-autoprocess-blog-analytics/*.deno-test.ts` does;
  - a Vitest text test (`tests/linktree-migration.test.ts`) checks grants, the floor and the cron name.
- **Nothing is dropped.** The baseline never contains `page_events`, `record_page_event` or `page_traffic`. LinkBio's old analytics data lives only in the throwaway Staging project (see `social-page-ownership.md` §4).
  - Optional: before Staging is retired (V2-26c), export its `linktree.page_events` to CSV outside both repos. No IPs or cookies were ever stored (`route.ts:5`). Not migrated by default.
- **App** (in this repo, one deploy after V2-26a is live):
  - security headers;
  - `<Analytics>` + `<ConsentBanner>` + privacy route + `data-track-type`;
  - the dashboard reads `linktree_page_analytics`;
  - remove `PageTracker.tsx`, `src/app/api/v1/events/route.ts`, the `/api/v1/events` exemption in `src/proxy.ts:17`, the `page_traffic` call in `src/lib/pages.ts`, and the event limiter use;
  - keep `rate-limit.ts` for `checkSlug`.
- **Deploying** (`supabase db push`, `supabase functions deploy linktree-ga4-sync`) happens in EOS-SOFT before merge, as its `AGENTS.md:428` requires. It needs authorization because it changes Eosoft's production project.

## 9. Impact on product ranking (`.claude/agents/analytics.md`)

The agent's architecture "Static page → Tracking API → Supabase" is replaced by "public page → GA4 → daily sync → `page_analytics_daily*`".

- **Signals** come from `page_analytics_daily_breakdown` where `key like 'product:%'` (clicks) and from `page_analytics_daily.views` (page views; per-product impressions are not tracked).
- **Deterministic:** ranking reads our stored table, not live GA4, so a run can be reproduced from the database.
- **Bias:** clicks from rejected-consent visitors and ad-block users are missing, and the last 2 days are still settling. Ranking should use D−3 and older, or weight recent days less.
- Pinned products and "no automatic publish without an approved rule" are unchanged.
- The agent file should be updated after approval. Only its tracking, data-security and rate-limit sections change.

## 10. Questions (all answered 2026-11-30)

| #     | Answer                                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GA-Q1 | Legal review under Decree 13/2023/NĐ-CP: **skipped by the user**. The banner text and privacy page are our own drafts. Kept as a risk (§11).                |
| GA-Q2 | GPC or DNT counts as "Từ chối" (§3.3).                                                                                                                      |
| GA-Q3 | One consent per domain, kept for 12 months.                                                                                                                  |
| GA-Q4 | Previews have no GA.                                                                                                                                         |
| GA-Q5 | `lorelia.co`; apex is canonical and `www` redirects 308 to it (§4).                                                                                         |
| GA-Q6 | Eosoft approves deploying the function, the cron job and the `_shared` GA client. Approval of the worker under LinkBio's AGENTS.md is still recorded in V2-25a. |
| GA-Q7 | Sync every 3 hours (`linktree-ga4-sync-3h`).                                                                                                                 |
| GA-Q8 | Nothing embeds Linktrees, so `frame-ancestors 'none'`.                                                                                                       |
| GA-Q9 | GA4 keeps 14 months; our daily tables are kept indefinitely.                                                                                                 |
| CSP   | `'unsafe-inline'` for public-page scripts is approved.                                                                                                      |

Still open: the Vercel plan is unknown. Nothing here depends on it.

## 11. Risks

- **No legal review (GA-Q1 skipped by the user):** the consent text, the privacy page and sending analytics data to Google abroad have not been checked against Decree 13/2023/NĐ-CP. If a review later requires changes (wording, a filing or impact-assessment dossier, a different consent model), the banner and privacy route must be updated, and data collected meanwhile may be affected.
- **Under-counting:** consent rejection, GPC/DNT, ad blockers and GA4 latency all lower the numbers; the dashboard notes say so.
- **CSP uses `'unsafe-inline'` for scripts** (approved) because of caching (§4). XSS safety relies on React escaping and the existing no-HTML rules.
- **Reused service account:** wide read scope across Eosoft properties (§7.3). Key rotation by EOS-SOFT also breaks our sync; the staleness note makes that visible.
- **GA4 API details are unverified.** The first production run must confirm dimension names, compatibility and quotas. The validator fails closed (no partial writes) when the response shape differs. With no separate Staging database, the first real run is on Eosoft's project: start the cron only after a manual `invoke_edge_function('linktree-ga4-sync', …)` for one date has been checked.
- **Shared project:** a slow or failing sync uses `pg_net` and edge-function capacity of Eosoft's project. One batch per date, with a lease, keeps that small.

## 12. Tasks

| ID     | Owner                     | Task                                                                                                                                                                                                       | Depends              | Acceptance                                                                                                                                                   |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V2-25a | architect                 | Approve this proposal; record the worker approval under LinkBio's AGENTS.md (§5.1)                                                                                                                         | —                    | Decisions recorded; orchestrator updates ARCHITECTURE, API_Contract, data-model, AGENTS, analytics agent                                                    |
| V2-25b | devops                    | GA4 setup checklist §6 (property, `lorelia.co` stream, custom dimensions, Enhanced Measurement, 14-month retention, Viewer for the service account); env vars §7 (production only); `www.lorelia.co` → apex 308 on the Vercel domain | V2-25a | Measurement ID set in production only; dimensions registered before go-live; `www` answers 308 to the apex; no secret in either repo                     |
| V2-25c | devops                    | Security headers + both CSPs (§4) in `next.config.ts` / `src/proxy.ts` (`'unsafe-inline'` approved, `frame-ancestors 'none'`, HSTS without `includeSubDomains` for now)                                  | V2-25a               | Vitest for header values per route type; manual check on a preview deployment: all headers present, YouTube/TikTok embeds and images load              |
| V2-25d | renderer + publisher      | `data-track-type`; `getPublishedPage` returns `pageId`; `<Analytics>` (page_view on first render and route change, `linktree_click` delegation); remove `PageTracker`, the events route and the proxy exemption | V2-25c, V2-26a | Vitest: event params, no `googletagmanager` in `BioPage`; snapshots updated; same props, so same cached HTML, for every visitor                         |
| V2-25e | frontend                  | `<ConsentBanner>` (no gtag before "Đồng ý"), `lt_consent` store, footer "Cài đặt cookie", privacy route + reserved names                                                                                  | V2-25d               | Vitest (jsdom): no Google script element before consent, after reject, or with GPC/DNT set; injected after accept; choice persists and expires after 12 months; withdrawing removes it; manual preview check that the editor never shows the banner |
| V2-26a | database                  | (baseline task, owned by the ownership proposal) includes `…_linktree_analytics.sql`: tables, `linktree_analytics_*` functions (service_role only, INVOKER), read RPCs, RLS with the floor, trigger, cron | V2-24a, V2-25a       | EOS-SOFT SQL test: holder and elevated read; non-holder, inactive and anon get 0 rows; `authenticated` cannot execute `linktree_analytics_*`; replace_day idempotent; Vitest migration text test |
| V2-25g | analytics + devops        | EOS-SOFT `supabase/functions/linktree-ga4-sync/` (EOS-SOFT GA client, only `LINKTREE_GA4_PROPERTY_ID`), `*.deno-test.ts`, EOS-SOFT `AGENTS.md` entry; deploy and first manual run with approval          | V2-25b, V2-26a, worker approval | Deno tests: mapping, validation, time-zone mismatch rejected, lease lost aborts, no provider body logged; one manual date fills rows, then the `linktree-ga4-sync-3h` cron is enabled |
| V2-25h | frontend                  | Dashboard reads `linktree_page_analytics` / `linktree_page_click_breakdown`; coverage, staleness and consent notes; remove the `page_traffic` call                                                         | V2-26a               | Vitest for mapping and empty or stale states; manual check against the database: ex-holder sees none                                                       |
| V2-25i | devops                    | Optional CSV export of Staging `page_events` before Staging is retired (V2-26c)                                                                                                                           | approval             | Export stored outside both repos, or recorded as skipped                                                                                                   |
| V2-25k | qa + reviewer             | Security and privacy review: CSP, no hits before consent, secret handling, RLS of analytics tables                                                                                                         | V2-25c..h            | No open high or critical findings                                                                                                                          |
| V2-25l | analytics                 | Update ranking design to read `page_analytics_daily_breakdown` (D−3 rule, consent bias)                                                                                                                    | V2-26a               | Documented deterministic algorithm with tests on seeded rows                                                                                               |

Dropped from rev. 1: V2-25f (now inside V2-26a) and V2-25j (no destructive drop is needed). Superseded: AN-01/AN-02 ingestion, and the "move event rate limit to Vercel Firewall" part of V2-41 (no event endpoint remains).
