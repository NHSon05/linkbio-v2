import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase-admin";
import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";
import { isValidGlobalSlug } from "@/lib/slug";

/** V2-14a: cache tags. Every cached lookup of a path carries pathTag(path); one that found a page or a
 * redirect also carries pageTag(page id). Publish/rename/delete refresh pageTag(id), plus pathTag of an
 * address that starts showing a page (new slug, first publish). */
export const pageTag = (pageId: string) => `page:${pageId}`;
export const pathTag = (path: string) => `path:${path}`;

export type PublishedPage = { site: PageView } | { redirectTo: string } | null;

const PATH = /^\/[a-z0-9][a-z0-9-]{2,29}$/;

/**
 * PUB-02 / V2-14a: the live snapshot of /{slug}, cached until publish/rename/delete refreshes it.
 * V2-24d: reads through linktree_get_published_page(), which only service_role may call, with the server-only
 * secret-key client. It returns live versions only, and nothing for a page whose social page is not active
 * (hidden), so drafts and hidden pages can never reach a public page.
 */
export async function getPublishedPage(slug: string): Promise<PublishedPage> {
  "use cache";
  cacheLife("max");
  const path = "/" + slug;
  cacheTag(pathTag(path));

  // Malformed or reserved addresses can never exist; skip the database for them.
  if (!isValidGlobalSlug(slug)) return null;

  const supabase = createAdminClient();
  // Throwing keeps a missing configuration from being cached as "page not found".
  if (!supabase) throw new Error("SUPABASE_SECRET_KEY is not set");
  const { data, error } = await supabase
    .rpc("linktree_get_published_page", { p_path: path })
    .maybeSingle<{
      page_id: string;
      config: unknown;
      redirect_to: string | null;
    }>();
  // Throwing keeps a temporary outage from being cached as "page not found".
  if (error)
    throw new Error(
      "Could not load published page: " + (error.code || "unknown"),
    );
  if (!data) return null;
  cacheTag(pageTag(data.page_id));
  if (data.redirect_to)
    // A redirect to itself would loop; treat it as broken data.
    return PATH.test(data.redirect_to) && data.redirect_to !== path
      ? { redirectTo: data.redirect_to }
      : null;
  try {
    return { site: pageViewFromConfig(data.config, slug) };
  } catch (err) {
    console.error("Published config is invalid", slug, err);
    return null;
  }
}
