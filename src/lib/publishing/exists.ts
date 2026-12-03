import "server-only";
import { CATEGORY_SLUG } from "@/lib/schemas/site";
import { isValidGlobalSlug } from "@/lib/slug";
import { createAdminClient } from "@/lib/supabase-admin";
import { isDashboardPath, parseWorkspacePath } from "@/lib/dashboard-url";
import { hasCategoryPath } from "@/templates/catalog";

const TARGET = /^\/[a-z0-9][a-z0-9-]{2,29}$/;

/**
 * First segments of the app's own routes; exists.test.ts keeps this equal to src/app. This is routing only:
 * reserved slug names live in the database (V2-24b), which keeps pages from taking these names.
 */
export const APP_ROOTS = ["api", "auth", "dashboard", "login"];

/**
 * V2-14c / V2-31b: the address to look up for a public path, or null when it cannot be one (app routes,
 * malformed slugs, assets, 4+ segments). Two segments are a category, /{slug}/{category}; three a subcategory.
 * V2-26a: redirects are single-segment /{old slug} only, so the old /{username}/{slug} form is gone.
 */
export function publicPagePath(pathname: string) {
  const parts = pathname.split("/");
  if (
    parts[0] !== "" ||
    APP_ROOTS.includes(parts[1]) ||
    !isValidGlobalSlug(parts[1] ?? "")
  )
    return null;
  if (parts.length === 2) return pathname;
  if (parts.length === 3) return CATEGORY_SLUG.test(parts[2]) ? pathname : null;
  if (parts.length === 4)
    return CATEGORY_SLUG.test(parts[2]) && CATEGORY_SLUG.test(parts[3])
      ? pathname
      : null;
  return null;
}

/** Static app routes with 2–3 segments; exists.test.ts keeps this equal to src/app. */
export const APP_PATHS = ["/auth/callback", "/auth/inactive"];

/**
 * A 2–3 segment path that reaches the public catalog routes but cannot be a public page (e.g. /login/x,
 * /son/Laptop). The proxy must answer 404 itself: inside the streamed route, notFound() keeps status 200.
 * File-like paths (a dot in the last segment) are left to Next, which serves public/ files.
 */
export function isStrayPublicPath(pathname: string) {
  if (isDashboardPath(pathname))
    return pathname !== "/dashboard" && parseWorkspacePath(pathname) === null;
  const parts = pathname.split("/");
  return (
    (parts.length === 3 || parts.length === 4) &&
    !APP_PATHS.includes(pathname) &&
    !pathname.startsWith("/_") &&
    !parts[parts.length - 1].includes(".") &&
    publicPagePath(pathname) === null
  );
}

export type PublicLookup = "page" | { redirectTo: string } | null;

type Row = { redirect_to: string | null; categories?: unknown };

/**
 * What a path from publicPagePath() is: a live page or category ("page"), an old address (308 target, keeping
 * the category part: /{old}/x → /{new}/x), or nothing (404). V2-24d: linktree_get_published_page() is
 * service_role only, so this reads with the server-only secret-key client; it answers nothing for a page whose
 * social page is not active, so hidden pages and their old addresses 404 on the next request even while their
 * render is cached.
 * Not memoized: an in-process memo kept serving a renamed slug (no 308) and could loop after renaming back.
 * Answers "page" when Supabase cannot answer, so an outage never hides real pages.
 */
export async function lookupPublicPage(path: string): Promise<PublicLookup> {
  const supabase = createAdminClient();
  if (!supabase) return "page";

  const [, slug, category, subcategory] = path.split("/");
  const root = "/" + slug;
  // Only category paths read the category tree.
  const { data: row, error } = await supabase
    .rpc("linktree_get_published_page", { p_path: root })
    .select(
      category === undefined
        ? "redirect_to"
        : "redirect_to, categories:config->catalog->categories",
    )
    .maybeSingle<Row>();
  if (error) {
    console.error(
      "lookupPublicPage: linktree_get_published_page failed",
      error.code || "unknown",
    );
    return "page";
  }
  if (!row) return null;
  if (row.redirect_to)
    return target(row.redirect_to, root, path.slice(root.length));
  return category === undefined ||
    hasCategoryPath(row.categories, category, subcategory)
    ? "page"
    : null;
}

/** Only same-site /{slug} targets, so bad data can never become an open redirect or a loop. */
function target(to: string, from: string, rest: string): PublicLookup {
  if (!TARGET.test(to) || to === from) return null;
  return { redirectTo: to + rest };
}
