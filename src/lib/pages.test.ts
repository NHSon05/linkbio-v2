import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const tables: Record<string, unknown[]> = {};
/** A query builder that answers every chain with the rows set for its table. */
const query = (table: string) => {
  const result = { data: tables[table], error: null };
  const chain: Record<string, unknown> = {
    then: (done: (r: typeof result) => unknown) => done(result),
    maybeSingle: async () => ({ data: tables[table][0] ?? null, error: null }),
  };
  for (const m of ["select", "order", "in", "eq"]) chain[m] = () => chain;
  return chain;
};
const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({
  createSessionClient: async () => ({
    from: query,
    rpc,
    schema: () => ({ from: query, rpc: async () => ({ data: true }) }),
  }),
}));

import {
  filterAllRows,
  filterMineRows,
  PAGE_SIZE,
  paginate,
} from "@/components/dashboard/picker";
import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import {
  brokenDraft,
  byActivity,
  getPageTraffic,
  listAllLinktrees,
  listLinktreePresets,
  listMySocialPages,
  loadPageDraft,
  resolveSocialPage,
} from "./pages";

const PAGE = "00000000-0000-4000-8000-000000000001";

const strip = ({ slug, ...config }: { slug: string }) => (
  expect(slug).toBe("shop"),
  config
);

// Review L4: the stand-in for a broken draft keeps the page's preset, so linktree_save_draft's D4 check accepts it.
describe("brokenDraft", () => {
  it.each([
    ["classic", "classic", "light"],
    ["shop-grid", "shop-grid", "light"],
    ["bento", "bento", "bento"],
    ["sage", "sage", "sage"],
    ["video-first", "video-led", "dark"],
    ["video-led", "video-led", "dark"],
    ["blank", "blank", "light"],
    [undefined, "classic", "light"],
    ["Bad Key!", "classic", "light"],
  ])("template %s → preset %s, style %s", (key, presetId, styleId) => {
    const page = brokenDraft(key, "shop");
    expect(page).toMatchObject({ presetId, styleId, slug: "shop" });
    expect(PageConfigV2Schema.safeParse(strip(page)).success).toBe(true);
  });
});

describe("listLinktreePresets", () => {
  it("uses the EOS-SOFT defaults as previews and preserves the RPC template key", async () => {
    tables.templates = [
      {
        key: "video-first",
        name: "Video-first",
        default_config: {
          template: "video-first",
          profile: { title: "Video mẫu" },
        },
      },
      {
        key: "blank",
        name: "Trang trống",
        default_config: {
          schemaVersion: 2,
          presetId: "blank",
          styleId: "light",
          profile: { title: "Tên của bạn" },
          elements: [],
        },
      },
    ];
    expect(await listLinktreePresets()).toMatchObject([
      {
        key: "video-first",
        name: "Video-first",
        preview: { presetId: "video-led", profile: { title: "Video mẫu" } },
      },
      {
        key: "blank",
        name: "Trang trống",
        preview: { presetId: "blank", elements: [] },
      },
    ]);
  });

  it("skips a preset whose default config cannot be rendered", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.templates = [
      {
        key: "classic",
        name: "Classic",
        default_config: { schemaVersion: 25 },
      },
    ];
    try {
      expect(await listLinktreePresets()).toEqual([]);
    } finally {
      error.mockRestore();
    }
  });
});

describe("loadPageDraft", () => {
  it("flags a draft that doesn't parse and builds its stand-in from the page's preset", async () => {
    tables.pages = [
      {
        id: PAGE,
        slug: "shop",
        draft_version_id: "v1",
        live_version_id: null,
        templates: { key: "bento" },
      },
    ];
    tables.page_versions = [
      {
        id: "v1",
        revision: 7,
        config: { schemaVersion: 2, presetId: "bento", profile: { title: 1 } },
      },
    ];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const page = await loadPageDraft(PAGE);
    expect(page).toMatchObject({ revision: 7, invalid: true, live: null });
    expect(page?.site).toMatchObject({ presetId: "bento", styleId: "bento" });

    tables.page_versions = [
      {
        id: "v1",
        revision: 8,
        config: { template: "bento", profile: { title: "Ok" } },
      },
    ];
    expect(await loadPageDraft(PAGE)).toMatchObject({ invalid: false });
  });

  it("answers null for a malformed id without querying", async () => {
    expect(await loadPageDraft("../x")).toBeNull();
  });
});

// V2-24c: GA4 daily analytics (linktree_page_analytics) replace the old traffic read; only synced dates come back.
describe("getPageTraffic", () => {
  it("asks linktree_page_analytics for 30 days of one page and zero-fills them", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          page_id: PAGE,
          date: "2026-11-29",
          views: 5,
          clicks: 2,
          fetched_at: "x",
        },
      ],
      error: null,
    });
    const traffic = await getPageTraffic(PAGE, "2026-11-30");
    expect(rpc).toHaveBeenCalledWith("linktree_page_analytics", {
      p_from: "2026-11-01",
      p_to: "2026-11-30",
      p_page_id: PAGE,
    });
    expect(traffic?.synced).toBe(true);
    expect(traffic?.days).toHaveLength(30);
    expect(traffic?.days.at(-2)).toEqual({
      day: "2026-11-29",
      views: 5,
      clicks: 2,
    });
  });

  it("reports not synced while GA4 has no data, and null on error", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await getPageTraffic(PAGE, "2026-11-30")).toMatchObject({
      synced: false,
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "PT400" } });
    expect(await getPageTraffic(PAGE, "2026-11-30")).toBeNull();
  });
});

// V2-24c (amended): linktree_all_linktrees() returns every social page; a page without a Linktree has null page fields.
describe("listAllLinktrees", () => {
  const SOCIAL = "00000000-0000-4000-8000-000000000002";
  const withPage = {
    page_id: PAGE,
    slug: "shop",
    status: "active",
    is_live: true,
    updated_at: "2026-11-29T10:00:00Z",
    social_page_id: "00000000-0000-4000-8000-000000000003",
    fullname: "Shop",
    platform_type: "tiktok",
    social_page_status: "active",
    holders: [
      {
        user_id: "u1",
        fullname: "An",
        avatar_url: "https://lh3.googleusercontent.com/a/an",
      },
    ],
    niche: "Traffic",
    niche_label: "Giao thông",
    niche_color: "orange",
  };
  const withoutPage = {
    page_id: null,
    slug: null,
    status: null,
    is_live: null,
    updated_at: null,
    social_page_id: SOCIAL,
    fullname: "Fanpage",
    platform_type: "facebook",
    social_page_status: "active",
    holders: null,
  };
  const unknownNiche = {
    niche: "Unknown",
    niche_label: null,
    niche_color: null,
  };
  const rpcRows = (all: unknown[]) =>
    rpc.mockImplementation(async (name: string) => ({
      data: name === "linktree_all_linktrees" ? all : [],
      error: null,
    }));

  it("keeps rows without a Linktree with null page fields, is_live false and holders []", async () => {
    rpcRows([withPage, withoutPage]);
    expect(await listAllLinktrees()).toEqual([
      withPage,
      { ...withoutPage, is_live: false, holders: [], ...unknownNiche },
    ]);
  });

  it("parses holders defensively: avatar_url missing or not a string is null, malformed entries are dropped", async () => {
    rpcRows([
      {
        ...withPage,
        holders: [
          { user_id: "u1", fullname: "An", active: true },
          { user_id: "u2", fullname: null, avatar_url: 42, active: "yes" },
          { user_id: "u3", fullname: "Chi", avatar_url: "  " },
          {
            user_id: "u4",
            fullname: 7,
            avatar_url: "https://lh3.googleusercontent.com/a/d",
          },
          { fullname: "no id" },
          null,
          "u5",
        ],
      },
    ]);
    expect((await listAllLinktrees())[0].holders).toEqual([
      { user_id: "u1", fullname: "An", avatar_url: null, active: true },
      { user_id: "u2", fullname: null, avatar_url: null },
      { user_id: "u3", fullname: "Chi", avatar_url: null },
      {
        user_id: "u4",
        fullname: null,
        avatar_url: "https://lh3.googleusercontent.com/a/d",
      },
    ]);
  });

  it("reads niche fields defensively on both lists (older database: Unknown)", async () => {
    rpc.mockImplementation(async (name: string) => ({
      data:
        name === "linktree_all_linktrees"
          ? [{ ...withPage, niche: "", niche_label: 5, niche_color: null }]
          : [
              {
                social_page_id: SOCIAL,
                fullname: "Fanpage",
                platform_type: "facebook",
                niche: "Pet",
                niche_color: "cyan",
              },
            ],
      error: null,
    }));
    expect(await listAllLinktrees()).toEqual([
      { ...withPage, ...unknownNiche },
    ]);
    expect(await listMySocialPages()).toEqual([
      {
        social_page_id: SOCIAL,
        fullname: "Fanpage",
        platform_type: "facebook",
        niche: "Pet",
        niche_label: null,
        niche_color: "cyan",
      },
    ]);
  });

  it("throws on a database error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(listAllLinktrees()).rejects.toThrow();
  });

  it("resolveSocialPage opens a Linktree and offers the create form for an active page without one", async () => {
    rpcRows([withPage, withoutPage]);
    expect(await resolveSocialPage(withPage.social_page_id, "u1")).toEqual({
      kind: "page",
      pageId: PAGE,
    });
    tables.social_pages = [
      {
        id: SOCIAL,
        fullname: "Fanpage",
        platform_type: "facebook",
        status: "active",
      },
    ];
    expect(await resolveSocialPage(SOCIAL, "u1")).toEqual({
      kind: "create",
      socialPageId: SOCIAL,
      fullname: "Fanpage",
      platform: "facebook",
    });
    tables.social_pages = [{ id: SOCIAL, status: "inactive" }];
    expect(await resolveSocialPage(SOCIAL, "u1")).toEqual({ kind: "missing" });
  });
});

describe("byActivity", () => {
  const row = (
    id: string,
    activity_at: string | null,
    page_id: string | null = id,
  ) => ({ page_id, social_page_id: "sp-" + id, activity_at });

  it("puts the most recent activity first and breaks ties by page id, rows without a time last", () => {
    const rows = [
      row("a", "2026-11-01T00:00:00Z"),
      row("x", null),
      row("c", "2026-12-03T08:00:00.123456+00:00"),
      row("b", "2026-12-03T08:00:00.123456+00:00"),
      row("d", "2026-11-20T00:00:00Z", null),
    ];
    expect(byActivity(rows).map((r) => r.page_id ?? r.social_page_id)).toEqual([
      "b",
      "c",
      "sp-d",
      "a",
      "x",
    ]);
  });

  it("falls back to updated_at when the database has no activity_at (older RPC)", () => {
    const rows = [
      {
        page_id: "a",
        social_page_id: "s1",
        updated_at: "2026-11-01T00:00:00Z",
      },
      {
        page_id: "b",
        social_page_id: "s2",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];
    expect(byActivity(rows).map((r) => r.page_id)).toEqual(["b", "a"]);
  });

  it("skips an unusable activity_at for updated_at", () => {
    const rows = [
      {
        page_id: "a",
        social_page_id: "s1",
        activity_at: "not a time",
        updated_at: "2026-12-02T00:00:00Z",
      },
      {
        page_id: "b",
        social_page_id: "s2",
        activity_at: "2026-12-01T00:00:00Z",
      },
    ];
    expect(byActivity(rows).map((r) => r.page_id)).toEqual(["a", "b"]);
  });

  it("keeps the activity order after the picker's filters and pagination", () => {
    const day = (d: number) =>
      `2026-11-${String(d).padStart(2, "0")}T00:00:00Z`;
    // 25 rows, odd days on tiktok; ids reversed against time so an id sort would show.
    const rows = Array.from({ length: 25 }, (_, i) => ({
      social_page_id: `sp-${String(25 - i).padStart(2, "0")}`,
      fullname: `Page ${i}`,
      platform_type: i % 2 ? "tiktok" : "facebook",
      page_id: null,
      slug: null,
      status: null,
      is_live: false,
      niche: "Unknown",
      niche_label: null,
      niche_color: null,
      activity_at: day(i + 1),
    }));
    const sorted = byActivity([...rows]);
    const times = (list: { activity_at?: string | null }[]) =>
      list.map((r) => r.activity_at);
    const desc = (list: { activity_at?: string | null }[]) =>
      expect(times(list)).toEqual(times(list).toSorted().reverse());

    const all = [paginate(sorted, 1).items, paginate(sorted, 2).items];
    expect(all.map((p) => p.length)).toEqual([PAGE_SIZE, 5]);
    expect(all[0][0].activity_at).toBe(day(25));
    desc(all.flat());

    const tiktok = filterMineRows(sorted, "", { platform: "tiktok" });
    expect(tiktok).toHaveLength(12);
    desc(tiktok);
    expect(paginate(tiktok, 1).items[0].activity_at).toBe(day(24));

    const allTiktok = filterAllRows(
      sorted.map((r) => ({
        ...r,
        updated_at: null,
        social_page_status: "active",
        holders: [],
      })),
      "",
      { platform: "tiktok" },
    );
    desc(allTiktok);
  });

  it("sorts both picker lists by activity before the client filters and paginates", async () => {
    const mine = (id: string, activity_at: string) => ({
      social_page_id: id,
      fullname: id,
      platform_type: "facebook",
      page_id: null,
      activity_at,
    });
    rpc.mockImplementation(async (name: string) => ({
      data:
        name === "linktree_my_social_pages"
          ? [
              mine("old", "2026-01-01T00:00:00Z"),
              mine("new", "2026-12-01T00:00:00Z"),
            ]
          : [
              { ...mine("old", "2026-01-01T00:00:00Z"), holders: [] },
              { ...mine("new", "2026-12-01T00:00:00Z"), holders: [] },
            ],
      error: null,
    }));
    expect((await listMySocialPages()).map((r) => r.social_page_id)).toEqual([
      "new",
      "old",
    ]);
    expect((await listAllLinktrees()).map((r) => r.social_page_id)).toEqual([
      "new",
      "old",
    ]);
  });
});
