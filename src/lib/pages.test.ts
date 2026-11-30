import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const tables: Record<string, unknown[]> = {};
/** A query builder that answers every chain with the rows set for its table. */
const query = (table: string) => {
  const result = { data: tables[table], error: null };
  const chain: Record<string, unknown> = {
    then: (done: (r: typeof result) => unknown) => done(result),
  };
  for (const m of ["select", "order", "in", "eq"]) chain[m] = () => chain;
  return chain;
};
vi.mock("@/lib/auth", () => ({
  createSessionClient: async () => ({ from: query }),
}));

import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import { brokenDraft, listPageDrafts } from "./pages";

const strip = ({ slug, ...config }: { slug: string }) => (
  expect(slug).toBe("shop"),
  config
);

// Review L4: the stand-in for a broken draft keeps the page's preset, so save_draft's D4 check accepts it.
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

describe("listPageDrafts", () => {
  it("flags a draft that doesn't parse and builds its stand-in from the page's preset", async () => {
    tables.pages = [
      {
        id: "p1",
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
    const [page] = await listPageDrafts();
    expect(page).toMatchObject({ revision: 7, invalid: true, live: null });
    expect(page.site).toMatchObject({ presetId: "bento", styleId: "bento" });

    tables.page_versions = [
      {
        id: "v1",
        revision: 8,
        config: { template: "bento", profile: { title: "Ok" } },
      },
    ];
    expect((await listPageDrafts())[0]).toMatchObject({ invalid: false });
  });
});
