import "server-only";
import { createSessionClient } from "@/lib/auth";
import { isValidGlobalSlug } from "@/lib/slug";
import { fillDays, vietnamToday, type TrafficDay } from "@/lib/analytics";
import type { StyleId } from "@/lib/schemas/page-v2";
import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";
import { parseNiche, type NicheFields } from "@/lib/niche";
import { workspaceCard, type WorkspaceCard } from "@/lib/workspace-card";

/** A page with its current draft as a v2 config (V2-57, v1 converted on read), and the live version visitors see. */
export type PageDraft = {
  id: string;
  revision: number;
  site: PageView;
  live: { revision: number; site: PageView } | null;
  /**
   * The stored draft doesn't parse (saved past the app's checks), so `site` is a stand-in (the live version or
   * an empty page). The editor treats it as unsaved: publishing saves the stand-in first, never `revision`.
   */
  invalid: boolean;
};

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** V2-24c: a row of linktree_my_social_pages(), the social pages the caller holds now, with their Linktree. */
export type MySocialPage = {
  social_page_id: string;
  fullname: string | null;
  platform_type: string | null;
  page_id: string | null;
  slug: string | null;
  status: string | null;
  is_live: boolean | null;
  /** Last activity: the Linktree's updated_at, else the social page's updated_at, else its created_at. */
  activity_at?: string | null;
} & NicheFields;

/**
 * V2-24c: a row of linktree_all_linktrees(): every social page for elevated users (admin/automation), 0 rows for
 * anyone else. page_id, slug, status and updated_at are null while the social page has no Linktree yet.
 */
export type AnyLinktree = {
  page_id: string | null;
  slug: string | null;
  status: string | null;
  is_live: boolean;
  updated_at: string | null;
  social_page_id: string;
  fullname: string | null;
  platform_type: string | null;
  /** Not 'active' = hidden from the public (404); elevated users keep access. */
  social_page_status: string | null;
  holders: Holder[];
  /** As MySocialPage.activity_at; absent from an older database, which falls back to updated_at. */
  activity_at?: string | null;
} & NicheFields;

/**
 * V2-24c: a holder of a social page; avatar_url is null when the account has none (or it is not a string).
 * active: whether the holder is an active app user; absent when the database does not return it (older RPC).
 */
export type Holder = {
  user_id: string;
  fullname: string | null;
  avatar_url: string | null;
  active?: boolean;
};

/** The holders array of a linktree_all_linktrees() row, parsed defensively: malformed entries are dropped. */
export function parseHolders(value: unknown): Holder[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((h) => {
    if (!h || typeof h !== "object") return [];
    const { user_id, fullname, avatar_url, active } = h as Record<
      string,
      unknown
    >;
    if (typeof user_id !== "string" || !user_id) return [];
    return [
      {
        user_id,
        fullname: typeof fullname === "string" ? fullname : null,
        avatar_url:
          typeof avatar_url === "string" && avatar_url.trim()
            ? avatar_url.trim()
            : null,
        ...(typeof active === "boolean" ? { active } : {}),
      },
    ];
  });
}

/**
 * The picker's order: most recent activity first, then the Linktree id (the social page id without one) so equal
 * times stay stable; rows without a time last. Sorts in place before the picker filters and paginates.
 */
export function byActivity<
  T extends {
    activity_at?: string | null;
    updated_at?: string | null;
    page_id: string | null;
    social_page_id: string;
  },
>(rows: T[]): T[] {
  // First usable time wins: an older database (or a "my" row) may lack activity_at.
  const time = (row: T) =>
    Date.parse(row.activity_at ?? "") ||
    Date.parse(row.updated_at ?? "") ||
    -Infinity;
  const id = (row: T) => row.page_id ?? row.social_page_id;
  return rows.sort(
    (a, b) => time(b) - time(a) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0),
  );
}

/** V2-24c: the picker's rows for a holder. Throws on a database error. */
export async function listMySocialPages(): Promise<MySocialPage[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("linktree_my_social_pages");
  if (error) throw new Error("Không đọc được danh sách trang mạng xã hội.");
  // niche fields: an older database without them reads as Unknown.
  return byActivity(
    ((data ?? []) as MySocialPage[]).map((row) => ({
      ...row,
      ...parseNiche(row),
    })),
  );
}

/**
 * V2-24c: every social page, with its Linktree when it has one, for elevated users ("Tất cả Linktree"); [] for
 * everyone else. Throws on a database error.
 */
export async function listAllLinktrees(): Promise<AnyLinktree[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("linktree_all_linktrees");
  if (error) throw new Error("Không đọc được danh sách Linktree.");
  const rows = ((data ?? []) as AnyLinktree[]).map((row) => {
    const hasPage = typeof row.page_id === "string" && row.page_id !== "";
    return {
      ...row,
      page_id: hasPage ? row.page_id : null,
      slug: hasPage ? (row.slug ?? null) : null,
      status: hasPage ? (row.status ?? null) : null,
      updated_at: hasPage ? (row.updated_at ?? null) : null,
      is_live: hasPage && row.is_live === true,
      holders: parseHolders(row.holders),
      ...parseNiche(row),
    };
  });
  return byActivity(rows);
}

export type LinktreePreset = { key: string; name: string; preview: PageView };

/** Use the same active defaults as linktree_create_page for the picker previews. */
export async function listLinktreePresets(): Promise<LinktreePreset[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("templates")
    .select("key, name, default_config")
    .eq("is_active", true)
    .order("key");
  if (error) {
    console.error("Linktree presets read failed", error.code || "unknown");
    return [];
  }
  return (data ?? []).flatMap(({ key, name, default_config: config }) => {
    const preview = parseOrNull(config, "mau");
    return preview ? [{ key, name, preview }] : [];
  });
}

export type SocialPageTarget =
  | { kind: "page"; pageId: string }
  | {
      kind: "create";
      socialPageId: string;
      fullname: string | null;
      platform: string | null;
    }
  | { kind: "missing" };

/**
 * V2-22a (amended): resolves a deep link by social page id to its Linktree's editor or the create form.
 * Holder: an active social page they hold. Elevated: any Linktree, and the create form for any active social
 * page. Anything else is "missing" (not found without access). This only decides what to show: every RPC
 * checks access again.
 */
export async function resolveSocialPage(
  socialPageId: string,
  userId: string,
): Promise<SocialPageTarget> {
  if (!UUID.test(socialPageId)) return { kind: "missing" };
  const mine = (await listMySocialPages()).find(
    (row) => row.social_page_id === socialPageId,
  );
  if (mine?.page_id) return { kind: "page", pageId: mine.page_id };
  if (mine)
    return {
      kind: "create",
      socialPageId,
      fullname: mine.fullname,
      platform: mine.platform_type,
    };

  const any = (await listAllLinktrees()).find(
    (row) => row.social_page_id === socialPageId,
  );
  if (any?.page_id) return { kind: "page", pageId: any.page_id };
  if (!(await isElevated(userId))) return { kind: "missing" };

  // Elevated users may create a Linktree for any active social page (Eosoft's RLS lets active users read them).
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .schema("public")
    .from("social_pages")
    .select("id, fullname, platform_type, status")
    .eq("id", socialPageId)
    .maybeSingle();
  if (error) {
    // Eosoft's grants on social_pages are not ours; a refusal looks like a missing page.
    console.error("social_pages read failed", error.code || "unknown");
    return { kind: "missing" };
  }
  if (!data || data.status !== "active") return { kind: "missing" };
  return {
    kind: "create",
    socialPageId,
    fullname: (data.fullname as string | null) ?? null,
    platform: (data.platform_type as string | null) ?? null,
  };
}

/** Eosoft's own role helpers, asked with the caller's session for the server-side user id. */
async function isElevated(userId: string) {
  const supabase = await createSessionClient();
  const pub = supabase.schema("public");
  const [admin, automation] = await Promise.all([
    pub.rpc("is_admin", { user_id: userId }),
    pub.rpc("is_automation", { user_id: userId }),
  ]);
  return admin.data === true || automation.data === true;
}

/** Resolves an EOS-SOFT ID link to the current slug visible to this user. */
export async function getVisiblePageSlug(
  pageId: string,
): Promise<string | null> {
  if (!UUID.test(pageId)) return null;
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("pages")
    .select("slug")
    .eq("id", pageId)
    .maybeSingle();
  if (error) throw new Error("Không đọc được trang.");
  return data?.slug ?? null;
}

/** Recent editable Linktrees, using the same session RLS as the editor. */
export async function listRecentWorkspaceCards(
  currentSlug: string,
): Promise<WorkspaceCard[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("pages")
    .select(
      "slug, live_version_id, draft:page_versions!pages_draft_version_fk(config)",
    )
    .neq("slug", currentSlug)
    .order("updated_at", { ascending: false })
    .order("slug")
    .limit(11);
  if (error) throw new Error("Không tải được danh sách Linktree.");

  return (data ?? []).map(({ slug, draft, live_version_id }) => {
    const version = Array.isArray(draft) ? draft[0] : draft;
    const site = version ? parseOrNull(version.config, slug) : null;
    return workspaceCard(slug, site, !!live_version_id);
  });
}

/** FE-02/V2-24c: one visible page with its latest draft and live version. */
export async function loadPageDraft(
  address: string,
  by: "id" | "slug" = "id",
): Promise<PageDraft | null> {
  if (by === "id" ? !UUID.test(address) : !isValidGlobalSlug(address))
    return null;
  const supabase = await createSessionClient();
  const { data: page, error } = await supabase
    .from("pages")
    .select("id, slug, draft_version_id, live_version_id, templates(key)")
    .eq(by, address)
    .maybeSingle();
  if (error) throw new Error("Không đọc được trang.");
  if (!page) return null;

  const { data: versions, error: versionError } = await supabase
    .from("page_versions")
    .select("id, revision, config")
    .in(
      "id",
      page.live_version_id
        ? [page.draft_version_id, page.live_version_id]
        : [page.draft_version_id],
    );
  if (versionError) throw new Error("Không đọc được bản nháp.");
  const byId = new Map(
    (versions ?? []).map((version) => [version.id as string, version]),
  );

  const version = byId.get(page.draft_version_id);
  if (!version) return null;
  const live = page.live_version_id && byId.get(page.live_version_id);
  const liveSite = live && parseOrNull(live.config, page.slug);
  const site = parseOrNull(version.config, page.slug);
  return {
    id: page.id,
    revision: Number(version.revision),
    // A draft saved past the app's checks (direct RPC call) must not lock its holders out of the dashboard.
    site:
      site ?? liveSite ?? brokenDraft(templateKey(page.templates), page.slug),
    invalid: !site,
    live:
      live && liveSite
        ? { revision: Number(live.revision), site: liveSite }
        : null,
  };
}

/** The embedded `templates(key)` row: an object, or an array depending on how the relation is typed. */
function templateKey(row: unknown): string | undefined {
  const t = (Array.isArray(row) ? row[0] : row) as { key?: unknown } | null;
  return typeof t?.key === "string" ? t.key : undefined;
}

// Same pattern as PageConfigV2Schema's presetId.
const PRESET_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PRESET_STYLES: Record<string, StyleId> = {
  "video-led": "dark",
  bento: "bento",
  sage: "sage",
};

/**
 * Stand-in for a draft that doesn't parse and has no live version. It keeps the page's own preset, so its
 * next save passes linktree_save_draft's D4 check (presetId = the template key, video-first saved as video-led).
 */
export function brokenDraft(
  templateKey: string | undefined,
  slug: string,
): PageView {
  const key = templateKey === "video-first" ? "video-led" : templateKey;
  const presetId = key && PRESET_ID.test(key) ? key : "classic";
  return pageViewFromConfig(
    {
      schemaVersion: 2,
      presetId,
      styleId: PRESET_STYLES[presetId] ?? "light",
      profile: { title: "Bản nháp lỗi, lưu lại để sửa" },
      elements: [
        { id: "el-profile", type: "profile" },
        { id: "el-socials", type: "social-links" },
      ],
    },
    slug,
  );
}

/**
 * The draft version linktree_publish_page() would publish (RLS: holders of the social page and elevated users);
 * null when the page or its draft is not visible. Throws on a database error.
 */
export async function readDraft(
  pageId: string,
): Promise<{ revision: number; config: unknown } | null> {
  const supabase = await createSessionClient();
  const { data: page, error } = await supabase
    .from("pages")
    .select("draft_version_id")
    .eq("id", pageId)
    .maybeSingle();
  if (error) throw new Error("Không đọc được trang: " + error.message);
  if (!page) return null;
  const { data: version, error: versionError } = await supabase
    .from("page_versions")
    .select("revision, config")
    .eq("id", page.draft_version_id)
    .maybeSingle();
  if (versionError)
    throw new Error("Không đọc được bản nháp: " + versionError.message);
  return version
    ? { revision: Number(version.revision), config: version.config }
    : null;
}

function parseOrNull(config: unknown, slug: string): PageView | null {
  try {
    return pageViewFromConfig(config, slug);
  } catch (err) {
    console.error("Stored page config is invalid", slug, err);
    return null;
  }
}

export const TRAFFIC_DAYS = 30;

/** Daily views/clicks for the dashboard; `synced` is false while no GA4 day has been fetched in the window. */
export type PageTraffic = { days: TrafficDay[]; synced: boolean };

/**
 * AN-02 / V2-24c: the last 30 days of one page from linktree_page_analytics() (GA4 daily sync, V2-25g). Only
 * synced dates come back, zero-filled per page; null when the query failed.
 */
export async function getPageTraffic(
  pageId: string,
  today = vietnamToday(),
): Promise<PageTraffic | null> {
  const end = Date.parse(today + "T00:00:00Z");
  const from = new Date(end - (TRAFFIC_DAYS - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("linktree_page_analytics", {
    p_from: from,
    p_to: today,
    p_page_id: pageId,
  });
  if (error) {
    console.error("Traffic query failed", error.code || "unknown");
    return null;
  }
  const rows = (
    (data ?? []) as {
      page_id: string;
      date: string;
      views: number;
      clicks: number;
    }[]
  )
    .filter((r) => r.page_id === pageId)
    .map((r) => ({
      day: r.date,
      views: Number(r.views),
      clicks: Number(r.clicks),
    }));
  return {
    days: fillDays(rows, TRAFFIC_DAYS, today),
    synced: rows.length > 0,
  };
}
