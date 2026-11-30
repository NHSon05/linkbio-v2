import "server-only";
import { createSessionClient } from "@/lib/auth";
import { fillDays, type TrafficDay } from "@/lib/analytics";
import type { StyleId } from "@/lib/schemas/page-v2";
import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";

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

/** V2-11a role matrix, low to high (data-model.md). */
const ROLES = ["viewer", "editor", "admin", "owner", "super_admin"] as const;
export type Role = (typeof ROLES)[number];

/** Unknown roles rank below viewer, so they get nothing. */
export const atLeast = (role: string, min: Role) =>
  ROLES.indexOf(role as Role) >= ROLES.indexOf(min);

/** V2-11d: the caller's company and role, read on the server (RLS returns only their own row). */
export async function getMembership(
  userId: string,
): Promise<{ companyId: string; role: Role }> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("company_members")
    .select("company_id, role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Không đọc được công ty: " + error.message);
  if (!data) throw new Error("Tài khoản chưa thuộc công ty nào.");
  return { companyId: data.company_id as string, role: data.role as Role };
}

/** FE-02/V2-11d: every page of the caller's company with its latest draft (RLS limits rows to the company). */
export async function listPageDrafts(): Promise<PageDraft[]> {
  const supabase = await createSessionClient();
  const { data: pages, error } = await supabase
    .from("pages")
    .select("id, slug, draft_version_id, live_version_id, templates(key)")
    .order("updated_at", { ascending: false });
  if (error)
    throw new Error("Không đọc được danh sách trang: " + error.message);
  if (!pages.length) return [];

  const { data: versions, error: versionError } = await supabase
    .from("page_versions")
    .select("id, revision, config")
    .in(
      "id",
      pages.flatMap((page) =>
        page.live_version_id
          ? [page.draft_version_id, page.live_version_id]
          : [page.draft_version_id],
      ),
    );
  if (versionError)
    throw new Error("Không đọc được bản nháp: " + versionError.message);
  const byId = new Map(
    versions.map((version) => [version.id as string, version]),
  );

  return pages.flatMap((page) => {
    const version = byId.get(page.draft_version_id);
    if (!version) return [];
    const live = page.live_version_id && byId.get(page.live_version_id);
    const liveSite = live && parseOrNull(live.config, page.slug);
    const site = parseOrNull(version.config, page.slug);
    return [
      {
        id: page.id,
        revision: Number(version.revision),
        // A draft saved past the app's checks (direct RPC call) must not lock the company out of the dashboard.
        site:
          site ??
          liveSite ??
          brokenDraft(templateKey(page.templates), page.slug),
        invalid: !site,
        live:
          live && liveSite
            ? { revision: Number(live.revision), site: liveSite }
            : null,
      },
    ];
  });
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
};

/**
 * Stand-in for a draft that doesn't parse and has no live version. It keeps the page's own preset, so its
 * next save passes save_draft's D4 check (presetId = the template key, video-first saved as video-led).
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
 * The draft version publish_page() would publish (RLS: the caller's company only); null when the page or
 * its draft is not visible. Throws on a database error.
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

/** AN-02: last 30 days of views/clicks per page id; null if they could not be loaded. */
export async function listPageTraffic(): Promise<Record<
  string,
  TrafficDay[]
> | null> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("page_traffic", {
    p_days: TRAFFIC_DAYS,
  });
  if (error) {
    console.error("Traffic query failed", error.message);
    return null;
  }
  const rows = new Map<
    string,
    { day: string; views: number; clicks: number }[]
  >();
  for (const r of data as {
    page_id: string;
    day: string;
    views: number;
    clicks: number;
  }[]) {
    const list = rows.get(r.page_id) ?? [];
    list.push({ day: r.day, views: Number(r.views), clicks: Number(r.clicks) });
    rows.set(r.page_id, list);
  }
  return Object.fromEntries(
    [...rows].map(([id, list]) => [id, fillDays(list, TRAFFIC_DAYS)]),
  );
}
