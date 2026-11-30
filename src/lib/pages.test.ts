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
  createSessionClient: async () => ({ from: query, rpc }),
}));

import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import { brokenDraft, getPageTraffic, loadPageDraft } from "./pages";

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
