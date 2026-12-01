# Proposal: social-page ownership replaces company tenancy (2026-11-30, rev. 2)

Status: **PROPOSAL**. It needs approval before any code or migration is written.

Revision 2 (user decisions, 2026-11-30): every database change now lives in the EOS-SOFT repo (`D:\EOS\EOS-SOFT`) and runs on Eosoft's shared Supabase database. LinkBio's 15 migrations are squashed into a new baseline there, written directly in the model below (task **V2-26a**). This repo keeps no `supabase/migrations`.

Decisions approved by the user on 2026-11-30:

1. A user signs in with an active email in Eosoft's `public.allowed_emails`. They see the social pages currently assigned to them, pick one, and create or edit that page's Linktree.
2. Each social page has exactly one Linktree. This replaces "several social pages → one Linktree" and `social_pages.linktree_id`.
3. No companies: the old company model (`companies`, `company_members`, `company_id`) is not carried into the baseline.
4. Users with the permission `admin`, `automation` or `superadmin` have **full rights on every Linktree**: read, edit, publish, rename, delete, media, products and analytics.
5. Analytics move to GA4 with a daily sync (`ga4-analytics.md`). The baseline therefore has no `page_events`, `record_page_event` or `page_traffic`.
6. (Answers, 2026-11-30, simplified the same day) A **hard** delete of a social page deletes its Linktree (foreign key cascade). While a social page's `status` is not `'active'`, its Linktree is **hidden** (public 404, no holder access) but kept, and it comes back unchanged when the status returns to `'active'` (§2.3).
7. (Answers, 2026-11-30) Sign-in is **Google only**. The email/password register, confirm, resend and forgot-password flows and the `onboarding` username screen are removed (§3.4, V2-24g).
8. (Answers, 2026-11-30) Only this app writes Linktree data (old Q5). Publish keeps its current delay of seconds (old Q9).

Eosoft paths are relative to `D:\EOS\EOS-SOFT\`. I read them and changed nothing there. "Unverified" means I could not confirm it from files.

## 1. Eosoft facts this design relies on

| #   | Fact                                                                                                                                                                                                                                                                                                         | Source                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | `public.allowed_emails (id, email unique, permission text[] default '{user}', status 'active'/'inactive', …)`. Only a superadmin may write it; any active app user may read it.                                                                                                                              | `supabase/migrations/20251112030000_create_allowed_emails.sql`, `20251218010225_add-permission-automation.sql`, `20260804190000_enforce_employee_status_lockout.sql:127`, `20260426215328_harden_allowed_emails_rls.sql`, `20260915070200_rls_rpc_storage_active_user_floor.sql:63` |
| E2  | `public.users.permission text[]` decides access. `is_admin(uid)` = `admin` or `superadmin`; `is_automation(uid)`; `is_superadmin(uid)`. All three are SECURITY DEFINER and executable by `authenticated`. Values seen: `user`, `admin`, `superadmin`, `automation`, `traffic`, `home`, `resources`, `x-traffic`. | `20260915173000_role_helpers_drop_row_security_side_effect.sql`, `20260310010000_add_superadmin_role.sql`                                                                    |
| E3  | `allowed_emails.permission` is a mirror. `update_user_permission` writes both columns. Eosoft's OAuth callback copies it into `users.permission` only on the first Eosoft login, while that is still `{user}`.                                                                                               | `20260314000000_add_update_permission_rpc.sql`, `app/auth/callback/route.ts:79-118`                                                                                          |
| E4  | `public.users.status` is `'active'`, `'inactive'` or `'banned'`.                                                                                                                                                                                                                                             | `20260806134000_banned_status_for_non_whitelisted_logins.sql`                                                                                                                |
| E5  | Active user: `public.is_active_app_user(uid)` requires `users.status = 'active'` and an active `allowed_emails` row. The zero-argument wrapper `is_active_app_user()` and `assert_active_app_user()` (raises `42501`) are executable by `authenticated`.                                                   | `20260627031200_create_amazon_web_ads_seeders.sql:23-42`, `20260915070200_…:28-45`                                                                                          |
| E6  | `public.handle_new_user()` runs from trigger `on_auth_user_created`. It bans signups that are not whitelisted (`banned_until = '9999-12-31'`), mirrors the user into `public.users`, and never raises.                                                                                                     | `20250101000001_sync_auth_users.sql:42`, `20260915070100_handle_new_user_whitelist_gate.sql`, `20260915090000_handle_new_user_finite_ban_timestamp.sql`                     |
| E7  | `public.social_pages (id uuid pk, platform_type, fullname, profile_url, status text default 'active' with no CHECK, …)`. Soft delete sets `status = 'inactive'` (admin only). Any active user may read it.                                                                                                | `20251223220000_create_social_pages_schema.sql`, `20260615040000_soft_delete_social_page_rpc.sql`, `20260915070200_…:330-333`                                               |
| E8  | `public.user_social_page (user_id → public.users on delete cascade, social_page_id → social_pages on delete cascade, holding_start_at, holding_end_at)`. One open row per `(user_id, social_page_id)`; **several users may hold one page at once**. Any active user may read it.                          | `20260209105841_social_page_migration_schema_v2.sql`, `20260209113405_…`, `20260210011300_…`, `20260915070200_…:406-409`                                                    |
| E9  | `public.own_social_page_ids()` (SECURITY DEFINER) returns the caller's pages with `holding_end_at IS NULL`. It does not check user or page status.                                                                                                                                                            | `20260728133000_add_is_intern_and_own_pages_helpers.sql:30-47`                                                                                                               |
| E10 | Conventions for new migrations:<ul><li>RLS on every new table, and every policy includes the `(SELECT public.is_active_app_user())` floor, `TO authenticated`;</li><li>a SECURITY DEFINER function revokes `PUBLIC, anon` first, calls `assert_active_app_user()`, and sets `search_path`;</li><li>**never grant `anon` anything**;</li><li>run `plans/260915-1144-security-incident-remediation/verify/rls-smoke.sql` and `anon-surface.sh` after RLS changes;</li><li>run `supabase db push` / `functions deploy` before merging;</li><li>document new tables and functions in its AGENTS.md.</li></ul> | `AGENTS.md:419-439`                                                                                                                                                          |
| E11 | SQL tests are `supabase/tests/*.sql`, run inside `BEGIN … ROLLBACK`, impersonating users with `set_config('request.jwt.claims', …)`. Migration text is checked by Vitest tests in `tests/*-migration.test.ts`.                                                                                             | `supabase/tests/manychat_page_scope_test.sql:1-40`, `tests/worker-control-orders-migration.test.ts`                                                                          |

Confirmed by the user (2026-11-30): social pages **are** hard-deleted as well as soft-deleted. A current assignment is exactly `holding_end_at IS NULL`, with no future-dated rows.

Unverified: the table grants on `social_pages` and `users`; which project EOS-SOFT's SQL tests run against ("the test project", `manychat_page_scope_test.sql:1`).

## 2. Data model (in the baseline)

### 2.1 The 1:1 link

`linktree.pages.social_page_id uuid not null unique references public.social_pages (id) on delete cascade`. A direct foreign key, because the baseline runs where Eosoft's tables really exist.

- **Why on our side:** Eosoft's DDL is untouched, the unique constraint enforces one Linktree per social page, and access becomes a single join through `user_social_page`.
- **Not null, cascade:** a Linktree cannot exist without its social page (decision 6), so there is no "unlinked" state and no relink RPC.
  - A hard delete in Eosoft cascades to `linktree.pages`, and from there to versions, redirects and analytics.
  - Side effect: Eosoft's delete statement now also deletes our rows inside its own transaction. The foreign key was accepted (Q-SP7, 2026-11-30).
- **Lock:** creating the foreign key takes a short `SHARE ROW EXCLUSIVE` lock on `public.social_pages`.

### 2.2 Lifecycle (access follows the page, not the person)

| Event in Eosoft                                                         | Effect                                                                                                                                                                       |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page reassigned                                                         | The old holder loses access on their next request. The new holder sees the existing draft, the live version and the analytics.                                              |
| No current holder                                                       | Only elevated users can read or write it. The public page stays live.                                                                                                        |
| Several current holders (E8; allowed, Q-SP5)                            | All of them can edit. Concurrent edits are serialized by `expected_revision` (409 `REVISION_CONFLICT`).                                                                     |
| Social page `status <> 'active'`                                        | **Hidden:** the public page and its old addresses answer 404 on the next request; holders lose access; elevated users still see and edit it. Nothing is deleted (§2.3).    |
| Status back to `'active'`                                               | Live again with the same slug, versions and analytics. No action needed.                                                                                                     |
| Social page hard-deleted                                                | The Linktree is **deleted** in the same transaction (foreign key cascade), with its versions, redirects and analytics.                                                       |
| User disabled (`allowed_emails` or `users.status` not `'active'`)       | All access is denied at once, at the database, even with an unexpired JWT (E5).                                                                                             |

`pages.owner_id` stays as "created by", nullable with `on delete set null`, for audit only.

### 2.3 When a social page is deleted or not active (Q-SP3, answered and simplified 2026-11-30)

**Status values.**
- Verified in EOS-SOFT: `'active'` (the default, `20251223220000_…`) and `'inactive'` (`soft_delete_social_page`, `20260615040000_…`; `components/amazon-tag-management/types.ts:42` documents `'active' | 'inactive'`).
- `'banned'` and `'archived'` appear in EOS-SOFT, but only for `users.status` and amazon tag tables. **I found neither for `social_pages`** _(unverified that they never occur)_.
- `status` has no CHECK constraint (E7), so the rule is written as `status <> 'active'`, which also covers values added later.

**Rule.**

| Case                              | Mechanism                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hard delete                       | `on delete cascade` from `public.social_pages` removes the Linktree, its versions, redirects and analytics. Nothing else runs.                                                                                                                                                                                                                                    |
| `status <> 'active'` (public)     | `linktree_get_published_page(p_path)` joins `public.social_pages` and returns no row unless `status = 'active'`, for **both** the live-page branch and the redirect branch, so old addresses of a hidden page do not 308 into a 404. It runs as `service_role` (§3.3), which reads `social_pages` without RLS. |
| `status <> 'active'` (dashboard)  | The holder rule already requires `status = 'active'` (§3.1), so holders lose access. Elevated users still see and edit the page, and the dashboard shows "Đang ẩn: trang mạng xã hội không hoạt động". Publishing while hidden is allowed and stays invisible until the status is active again.                                                                    |
| Back to `'active'`                | Live again, unchanged. No job, trigger or cache action needed (see caching below).                                                                                                                                                                                                                                                                                 |

**Caching: how the 404 takes effect** (verified in this repo):

- The proxy runs `lookupPublicPage()` on every public path. That function calls `get_published_page` with **no cache and no memo** (`src/lib/publishing/exists.ts:56-63`; it returns `null` when there is no row). The proxy turns `null` into a 404 rewrite before the page renders (`src/proxy.ts:21-24`).
- The rendered page data is cached per page (`'use cache'`, `cacheLife("max")`, tags `page:`/`path:`, `src/lib/publishing/published.ts:21-25`). A status change in Eosoft does not touch those tags. That doesn't matter, because the uncached proxy check gates every request before the cached render is served. When the status returns to `'active'`, the proxy answers "page" again and the still-cached render is served. If someone published meanwhile, `updateTag` has already refreshed it.
- **Staleness window: none in the normal path.** The change is visible on the next request. Remaining cases:
  - **Outage:** `lookupPublicPage` answers "page" when Supabase errors (`exists.ts:61, 90-96`, chosen so an outage never hides real pages). During a database outage a hidden page can be served from cache.
  - **Vercel edge cache:** if Vercel's CDN served a cached HTML response without running the proxy, the 404 would wait for that entry to expire. Proxy (middleware) runs before the CDN cache on Vercel _(unverified)_. TASKS V2-04a measured `x-vercel-cache: HIT` on a public page, but not whether the proxy ran. Check this once on a deployment.
  - **Open tab:** a visitor who already has the page open keeps seeing it; the next navigation or reload is gated.

**Accepted trade-offs (user, 2026-11-30):**
- Images of a hard-deleted Linktree stay orphaned in `linktree-media/<page_id>/`. A manual cleanup script may follow later. SQL deletes on `storage.objects` are blocked by default (`20261126110000_media_bucket.sql:22-23`), so such a script must use the Storage API.
- There is no deletion log.
- A hidden Linktree keeps its slug until it is hard-deleted.

After a hard delete the slug and redirects are freed; TASKS V2-15c item 3 (do not let old links be captured) stays open.

## 3. Authorization

### 3.1 Rule

- **Active** = `public.is_active_app_user()` (E5). This is the floor of every policy and RPC.
- **Holder of P** = active user, P in `public.own_social_page_ids()` (E9), and `social_pages.status = 'active'`.
- **Elevated** = active user and (`public.is_admin(auth.uid())` or `public.is_automation(auth.uid())`). The source of truth is `users.permission` (E2). Someone whose first login is through LinkBio keeps `{user}` until they log in to Eosoft (E3). This fails safe, and Eosoft keeps it as is (Q-SP6, 2026-11-30).
- **Eligible pages:** any social page assigned to the user, on any platform, with no extra limits for interns (Q-SP9, 2026-11-30).
- **Access to page X** = holder of X's social page, or elevated. The same predicate decides reads and writes.

| Action                                                                       | Holder of P (P's Linktree only) | Elevated (every Linktree)                        | Anyone else (incl. inactive, banned, anon) |
| ---------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| Read metadata, drafts, versions, redirects                                   | ✓                               | ✓                                                | 404 / 0 rows                               |
| Analytics (daily GA4 tables)                                                 | ✓                               | ✓                                                | 0 rows                                     |
| Create (one per social page)                                                 | ✓ for P                         | ✓ for any active social page without a Linktree  | 404                                        |
| Save draft, media, products (catalog in the config)                          | ✓                               | ✓                                                | 404                                        |
| Publish, rename, delete (delete allowed for holders: Q-SP2, 2026-11-30)       | ✓                               | ✓                                                | 404                                        |
| Public read of a live page                                                   | server only (§3.4)              | server only                                      | server only                                |

### 3.2 Helpers (`linktree_private`) and RLS sketch

The helpers are SECURITY INVOKER, `plpgsql`, STABLE, with an explicit `search_path`. They call Eosoft's own definer helpers (E2, E5, E9), which `authenticated` can already execute, and read `public.social_pages` under Eosoft's own RLS. So there are **no new SECURITY DEFINER helpers**, and if Eosoft tightens its RLS the checks fail closed. The write RPCs follow EOS-SOFT's rule for SECURITY DEFINER (E10).

```sql
linktree_private.linktree_is_elevated() returns boolean
  := coalesce(public.is_active_app_user(), false)
     and (public.is_admin(auth.uid()) or public.is_automation(auth.uid()));

linktree_private.linktree_my_social_page_ids() returns uuid[]   -- '{}' when inactive
  := case when coalesce(public.is_active_app_user(), false) then
       (select coalesce(array_agg(sp.id), '{}') from public.social_pages sp
        where sp.id = any (public.own_social_page_ids()) and sp.status = 'active')
     else '{}' end;

linktree_private.linktree_can_access_page(p_page_id uuid) returns boolean
linktree_private.linktree_can_access_page_folder(p_folder text) returns boolean  -- uuid regex before cast
linktree_private.linktree_page_for(p_page_id uuid) returns linktree.pages      -- definer RPCs; row lock
  -- PT401 no uid; PT403 INACTIVE_USER; PT404 PAGE_NOT_FOUND unless holder or elevated

create policy linktree_pages_select on linktree.pages for select to authenticated using (
  (select public.is_active_app_user())                         -- EOS-SOFT floor (E10)
  and (social_page_id = any ((select linktree_private.linktree_my_social_page_ids()))
       or (select linktree_private.linktree_is_elevated())));
-- page_versions / url_redirects / page_analytics_daily*: floor + exists (select 1 from linktree.pages p where p.id = page_id)
-- media_assets: floor + linktree_can_access_page(page_id) for select/insert/delete
-- storage.objects, bucket 'linktree-media': insert/delete with floor + linktree_can_access_page_folder((storage.foldername(name))[1])
```

**Grants:**

- `usage` on `linktree_private` to `authenticated`, because policies call the helpers. PostgREST does not expose that schema.
- `revoke execute on all functions in schema linktree_private from public`, plus matching default privileges, then `grant execute` on the four helpers above only.
- `anon` gets **nothing** in either schema (E10). Schema `linktree` must be added to Eosoft's Data API exposed schemas, which is a project setting.

**Naming:** objects inside `linktree` / `linktree_private` are schema-qualified. Everything in shared namespaces carries a `linktree` prefix: cron jobs, edge functions, the `linktree-media` bucket, storage policies, vault secrets, env vars. To be safe I also prefix the helper and RPC names with `linktree_` as shown, which costs nothing.

### 3.3 RPCs in the baseline (API_Contract after approval)

| RPC                                                                       | Behaviour                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linktree.linktree_create_page(p_social_page_id, p_template_key, p_slug)` | Allowed for a holder, or for an elevated user on any active social page. Errors: 404 `SOCIAL_PAGE_NOT_FOUND`; 409 `LINKTREE_EXISTS` (by constraint name); 409 `SLUG_TAKEN`; 400 `INVALID_SLUG`. Creates `linktree.profiles` lazily. |
| `linktree_save_draft`, `linktree_publish_page`, `linktree_rename_page`, `linktree_delete_page` | Same semantics as today's `save_draft` / `publish_page` / `rename_page` / `delete_page`, access via `linktree_page_for`. Elevated users can act on hidden pages (`status <> 'active'`); holders cannot. |
| `linktree_slug_available(slug)`                                           | Active user. `slug_held_by_other` is keyed by page: a redirect owned by another page makes a slug taken.                                                                                                                    |
| `linktree_my_social_pages()` (INVOKER)                                    | For the picker: `social_page_id, fullname, platform_type, page_id, slug, status, is_live`, for the holder set only.                                                                                                         |
| `linktree_all_linktrees()` (INVOKER)                                      | For elevated users: every Linktree with its social page name and current holders. 0 rows for everyone else.                                                                                                                 |
| `linktree_get_published_page(p_path)`                                     | **Granted to `service_role` only.** It is the anon read today (`20261126120000_global_slug.sql:226`), which breaks E10 "never grant anon".                                                                                  |

### 3.4 App changes

- **Public reads:** `getPublishedPage` (`src/lib/publishing/published.ts`) and the proxy lookup (`src/lib/publishing/exists.ts`) switch to the server-only secret-key client. Nothing changes in the browser.
- **Picker:** the dashboard home becomes a social page picker. Elevated users get an "All Linktrees" tab with full rights. The editor stays keyed by page id.
- **Writes:**
  - `uploadImage(pageId, file)` writes to `${pageId}/…`;
  - `createPage` takes `socialPageId`;
  - the role-based hiding of controls goes away.
- **Sign-in, Google only (answered 2026-11-30):**
  - Eosoft's trigger bans non-whitelisted signups (E6). Our callback (`src/app/(auth)/auth/callback/route.ts`) also shows GoTrue's "banned" error as "not allowed", and after exchanging the code it calls `public.is_active_app_user()`: if that returns false, it signs out.
  - The dashboard layout rechecks on every request.
  - We never write `public.users` or `allowed_emails`.
  - **Removed:**
    - `src/app/(auth)/register/**` (including `resend`);
    - `src/app/(auth)/auth/confirm/**` (including `verify/route.ts`);
    - `src/app/(auth)/forgot-password/`;
    - the password parts of `login/LoginForm.tsx` and `login/actions.ts`;
    - `src/lib/emailConfirmation.ts`;
    - the matching branches in `src/proxy.ts` (`EMAIL_CONFIRM_PATH`, `EMAIL_VERIFY_PATH`, `publicAuthPages`).
  - `/login` keeps only `GoogleSignInButton`.
  - The removed route names stay in the reserved list, so old links cannot become Linktree slugs.
  - Email sign-in should also be turned off in Supabase Auth settings, which is Eosoft's project setting and Eosoft's call.
  - `src/app/(auth)/onboarding/` (username claim) is removed too (Q-SP14, answered 2026-11-30), together with its redirect in `src/lib/auth.ts` (the "looping through /onboarding" guard near line 71). `onboarding` stays a reserved name.
- **No auth trigger of ours:** this avoids the `on_auth_user_created` name clash (E6) and any risk to Eosoft signups.
- **Starters and reserved names have one copy, in EOS-SOFT migrations (Q-SP12, answered 2026-11-30, option 2):**
  - Template starters exist only as `linktree.templates.default_config` rows seeded by EOS-SOFT migrations. The app already reads templates from the database.
  - Reserved slug names exist only in `linktree_private.linktree_reserved_names()`. The database enforces them (check constraint on `pages.slug`), and `linktree_slug_available` returns `'reserved'`.
  - The frontend drops its own list. `RESERVED_USERNAMES` in `src/lib/schemas/username.ts` and the reserved checks in `isValidGlobalSlug` / `suggestSlug` keep only the format rule, and the create/rename forms rely on `linktree_slug_available`.
  - If a client ever needs the list, add a read RPC `linktree_reserved_names_list()` for active users. It is not needed now.
  - Adding a new top-level route therefore requires an EOS-SOFT migration that extends the list, deployed before the route ships.
- **Tests that read `supabase/migrations`** in this repo are removed or rewritten:

  | Test                                         | Today                                           | Change                                                                                                                     |
  | -------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
  | `src/lib/renderer/BioPage.test.tsx:114`      | Snapshots of the latest starter per template    | Use fixture configs kept in the test (no claim to equal the DB seed). Snapshots keep testing the renderer.                 |
  | `src/lib/schemas/site.test.ts:58`            | Every starter parses with `PageConfigSchema`    | Removed here. Moved to EOS-SOFT as a partial check (below).                                                                |
  | `src/lib/reserved.test.ts:23`                | SQL list = `RESERVED_USERNAMES` = app routes    | Removed. "App routes are reserved" becomes a **known gap** (below).                                                        |
  | `src/lib/schemas/username.test.ts:23`        | Username regex = `profiles.sql`                 | Removed (username has no URL role; onboarding is removed, Q-SP14).                                                                            |

- **Checks moved to EOS-SOFT** (`tests/linktree-migration.test.ts`, Vitest over the migration text, E11): each seeded starter is valid JSON with `schemaVersion: 1`, a `template` key equal to its row's `key`, and the top-level fields `PageConfigSchema` requires. EOS-SOFT cannot import LinkBio's Zod schema, so this is a partial check.
- **Known gaps:**
  - full `PageConfigSchema` validation of seeded starters. Mitigation: the editor already parses every loaded config, so a bad starter fails visibly on first use; add a server log in the template gallery when a starter does not parse;
  - "every top-level app route is reserved". Mitigation: a checklist item in LinkBio PRs that add a route under `src/app/`; the proxy's `APP_PATHS` test in this repo still covers routing.
- **Deep link (V2-22a):** by social page id, `/admin/social-pages/{socialPageId}` → editor or create form; 404 without access.
- **No Eosoft UI integration** of the Linktree link is needed (Q-SP8, 2026-11-30).

## 4. Baseline in EOS-SOFT (V2-26a)

Written on a **new branch** in EOS-SOFT, not the checked-out `feat/improve-ui-traffic`. Timestamps come after EOS-SOFT's newest migration at the moment of writing (today that is `20261130120000_content_library_planner_posts.sql`); recheck before committing.

| File (indicative)                         | Contents                                                                                                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `…_linktree_schema.sql`                   | Schemas `linktree` and `linktree_private` and their grants (no `anon`). Tables `profiles` (minimal), `templates`, `pages` (global slug rules, `social_page_id` not null, unique, foreign key `on delete cascade`), `page_versions` (immutable snapshots, version pointers), `url_redirects`, `media_assets` (`page_id`). No companies, products, page_products, deployments or page_events. |
| `…_linktree_access.sql`                   | Helpers (§3.2), RLS with the floor, bucket `linktree-media` and its storage policies.                                                                                                                                      |
| `…_linktree_rpcs.sql`                     | RPCs (§3.3), `linktree_reserved_names()`, `linktree_slug_held_by_other`.                                                                                                                                                   |
| `…_linktree_templates_seed.sql`           | The latest starter of each template (today: `20261125090000_template_starters.sql` and `20261127090000_template_bento.sql`). From then on, this is the only copy (Q-SP12); later starter changes are new EOS-SOFT migrations. |
| `…_linktree_analytics.sql`                | GA4 daily tables, sync state, sync functions and cron (`ga4-analytics.md` §5).                                                                                                                                             |
| `supabase/tests/linktree_access_test.sql` | E11-style test (cases below).                                                                                                                                                                                              |
| `tests/linktree-migration.test.ts`        | Vitest text checks: no `anon` grants, floor in every policy, `REVOKE … FROM PUBLIC, anon` on every definer function, names prefixed, plus the partial starter check (§3.4).                                                |
| EOS-SOFT `AGENTS.md`                      | Document the new schema, tables, RPCs, the `linktree-ga4-sync-3h` cron job and the `linktree-ga4-sync` edge function (E10).                                                                                                |

**SQL test cases** (with real Eosoft tables, test users inserted as in E11):

- holder vs ex-holder (`holding_end_at` set) vs non-holder;
- two concurrent holders;
- social page set to `'inactive'`: the holder is denied; an elevated user can still read and edit; `linktree_get_published_page` returns no row for the slug **and** for its old redirect paths; setting it back to `'active'` returns the same live config;
- hard delete of a social page removes the Linktree with its versions, redirects and analytics rows;
- `allowed_emails` inactive and `users.status = 'banned'` with a valid JWT;
- admin, superadmin and automation each read and write every page (create for another holder's page, draft, publish, rename, delete, media);
- a `traffic`-only user without an assignment gets 404 everywhere;
- a second create for the same social page → 409 `LINKTREE_EXISTS`;
- storage upload into another page's folder or a non-uuid folder is denied;
- `authenticated` cannot execute non-helper `linktree_private` functions;
- `anon` has no privilege on anything in `linktree*`.

Also run EOS-SOFT's `rls-smoke.sql` and `anon-surface.sh`.

**LinkBio CI** runs lint, typecheck and Vitest only. Supabase start, `rls_test.sql` and E2E against a local database are removed (V2-26b). `supabase/tests/rls_test.sql` and `supabase/migrations/` leave this repo once V2-26a is merged.

**Current LinkBio Staging project:** throwaway test data. It is not migrated (2 companies and a few pages, per the brief; I did not query it). Resetting, pausing or deleting it still needs explicit user approval when it is done (V2-26c).

## 5. Questions

Answered 2026-11-30:

| #       | Answer                                                                                                                                          |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Q-SP2   | A holder may delete their Linktree.                                                                                                             |
| Q-SP12  | Option 2: starters and reserved names live only in EOS-SOFT migrations; the frontend reads them from the database (§3.4).                       |
| Q-SP3   | Not deleted; hidden while the social page is not active (public 404, holders lose access, elevated users keep it). A hard delete of the social page cascades (§2.3). |
| Q-SP14  | Remove `onboarding` too; keep its route name reserved.                                                                                          |
| Q-SP4   | A current assignment is exactly `holding_end_at IS NULL`; there are no future-dated rows.                                                       |
| Q-SP5   | Concurrent holders are allowed, and all may edit.                                                                                               |
| Q-SP6   | No change: a first login through LinkBio stays `{user}` until the user logs in to Eosoft (fail-safe).                                          |
| Q-SP7   | The foreign key is accepted, and social pages do get hard-deleted, so the key is `on delete cascade`.                                           |
| Q-SP8   | Eosoft's UI does not need to show the Linktree.                                                                                                 |
| Q-SP9   | No extra limits: any page assigned to the user.                                                                                                 |
| Q-SP13  | Previews use a Supabase test project; not our concern.                                                                                          |
| Data API | Exposing schema `linktree` in Eosoft's project is approved.                                                                                    |
| Deploy  | Deploying functions, cron jobs and the `_shared` client in Eosoft's project is approved.                                                        |
| Old Q5  | Only this app writes Linktree data.                                                                                                             |
| Old Q9  | Publish keeps its current delay (seconds).                                                                                                      |

Still open:

- **Vercel plan:** unknown. Nothing in these proposals depends on it any more (no Vercel Cron).

## 6. Risks

- **Coupling to Eosoft helpers:** a signature change in E2, E5 or E9 breaks access, failing closed. Covered by the SQL test in EOS-SOFT.
- **Eosoft RLS drift on `social_pages`:** holders lose access (fail closed).
- **Hard delete loses user data at once:** an Eosoft hard delete removes the Linktree, its versions and analytics with no undo and no log. Its images stay orphaned in Storage. These trade-offs were accepted on 2026-11-30.
- **Cascade inside Eosoft's transaction:** Eosoft's delete now also deletes our rows. There are no triggers of ours on those rows, so only a database error could roll back Eosoft's delete.
- **Hidden pages:**
  - while hidden, a Linktree keeps its slug, so nobody else can take it (accepted);
  - during a database outage the proxy fails open and a hidden page can be served from cache (§2.3);
  - whether Vercel's edge cache can bypass the proxy is _unverified_.
- **Broad elevated rights:** one compromised elevated account can change any public Linktree. Mitigated by the active-user floor, `created_by` on every version, and immutable versions that can be republished.
- **Two repositories:** a LinkBio code change that needs a database change waits for an EOS-SOFT merge and `db push` (E10). Contract drift is caught only by the EOS-SOFT tests.
- **Drift between LinkBio code and the single DB copy of starters and reserved names (Q-SP12):**
  - a renderer or `PageConfigSchema` change can make a seeded starter invalid, and EOS-SOFT's partial check will not notice;
  - a new top-level LinkBio route can be claimed as a slug if nobody extends `linktree_reserved_names()` first. Existing pages with that slug would then shadow or be shadowed by the route.
  - Nothing in either CI catches these automatically. Mitigations are the checklist item, the editor's parse error, and the gallery log (§3.4).
- **Public reads move to the secret key on the server:** the key must stay in server-only modules (it already does in `src/lib/supabase-admin.ts`, imported by `src/app/api/v1/events/route.ts`).

## 7. Tasks

| ID     | Owner                   | Task                                                                                                                                                                                                       | Depends                   | Acceptance                                                                                                                     |
| ------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| V2-24a | architect               | Approve this proposal                                                                                                                                                                                     | —                         | Decisions recorded; orchestrator updates data-model, API_Contract, ARCHITECTURE, `docs/template-authoring.md` (starters now added through EOS-SOFT migrations) |
| V2-26a | database                | Squashed baseline in EOS-SOFT on a new branch (§4): schema (cascade foreign key), access, RPCs (`linktree_get_published_page` hides pages whose social page is not active, redirects included), seed, GA4 analytics, SQL test, Vitest migration test, EOS-SOFT AGENTS.md entries | V2-24a, V2-25a | SQL test passes on a local or test database (including the hide/restore and cascade cases); `rls-smoke.sql` and `anon-surface.sh` clean; EOS-SOFT lint, typecheck and Vitest pass; `db push` only with approval |
| V2-24g | frontend (auth)         | Google-only sign-in: remove register (incl. resend), `auth/confirm` (incl. verify), forgot-password, **onboarding**, password parts of `LoginForm`/`login/actions.ts`, `emailConfirmation.ts`, the onboarding redirect in `src/lib/auth.ts`, and their proxy branches and `APP_PATHS` entries (`exists.ts:28-34`); the names stay reserved in EOS-SOFT | V2-24a | Lint, typecheck, Vitest (incl. the `APP_PATHS` sync test); no `signInWithPassword`/`signUp`/`resetPasswordForEmail` left (`rg`); `/login` shows Google only; a signed-in user lands on the picker without `/onboarding`; removed paths 404 |
| V2-24h | publisher + qa          | Check once on a Vercel deployment that a hidden page answers 404 on the next request while its render is cached (does the proxy run before Vercel's edge cache?)                                           | V2-26a, V2-26c            | Result recorded: status flipped in a test project → 404 within one request, back to `'active'` → 200, same content                    |
| V2-24b | frontend                | Q-SP12 option 2: remove `reserved.test.ts` and `username.test.ts`; rewrite `BioPage.test.tsx` with fixture configs; drop the starter parse in `site.test.ts`; frontend drops `RESERVED_USERNAMES` and relies on `linktree_slug_available`; gallery logs starters that fail `PageConfigSchema`; add the "new route → reserve it in EOS-SOFT" PR checklist item | V2-24a | Lint, typecheck, Vitest green with no reads under `supabase/` (`rg "supabase/migrations" src` empty); reserved slugs still rejected by the server (manual check) |
| V2-24c | frontend                | Picker, create from a social page, elevated "All Linktrees", `uploadImage(pageId)`, remove company and role UI, RPC names `linktree_*`                                                                    | V2-26a                    | Lint, typecheck, Vitest; manual check against a database with V2-26a recorded                                                 |
| V2-24d | frontend (auth)         | Sign-in gate = `is_active_app_user()` in the callback and dashboard layout; public reads through the server-only secret key (replaces V2-03b, V2-20c)                                                     | V2-26a                    | Unit tests for gate decisions; inactive or unlisted account is signed out; no secret in client bundles (build check)          |
| V2-26b | devops                  | Strip database steps from LinkBio CI (keep lint, typecheck, Vitest)                                                                                                                                       | V2-26a merged             | CI green without Supabase                                                                                                     |
| V2-26c | devops + orchestrator   | Point the app at Eosoft's Supabase; retire the LinkBio Staging project (approval needed when executed)                                                                                                    | V2-26a deployed, Eosoft   | Production sign-in and `/{slug}` work; Staging action recorded with approval                                                  |
| V2-24e | reviewer / qa           | Security review of helpers, grants, storage policies, the sign-in gate and the public read path                                                                                                           | V2-26a, V2-24c, V2-24d    | No open high or critical findings                                                                                             |
| V2-22a | frontend                | (amended) Deep link by social page id; 404 without access                                                                                                                                                 | V2-24c                    | Manual or E2E check against a test database                                                                                   |

Dropped: V2-11e, V2-21a/b, V2-20b, the Staging rollout and the destructive "migration B" from rev. 1 (the baseline never contains company objects), `linktree_link_social_page` (no unlinked pages any more), and the deletion cleanup of the previous draft: V2-24f (`linktree-storage-cleanup`), cron `linktree-cleanup-15m`, `linktree_cleanup_orphans()`, `page_deletions` and the `AFTER DELETE` trigger.
