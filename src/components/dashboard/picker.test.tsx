import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(auth)/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/(dashboard)/actions", () => ({ createPage: vi.fn() }));

import { DashboardAvatar, initials, safeAvatarUrl } from "./avatar";
import type { AnyLinktree, MySocialPage } from "@/lib/pages";
import {
  ALL,
  filterAllRows,
  filterMineRows,
  holderOptions,
  NicheTag,
  nicheOptions,
  NO_HOLDER,
  paginate,
  PAGE_SIZE,
  platformLabel,
  platformOptions,
  SocialPagePicker,
} from "./picker";

const row = (over: Partial<AnyLinktree>): AnyLinktree => ({
  page_id: null,
  slug: null,
  status: null,
  is_live: false,
  updated_at: null,
  social_page_id: "00000000-0000-4000-8000-00000000000a",
  fullname: null,
  platform_type: null,
  social_page_status: "active",
  holders: [],
  niche: "Unknown",
  niche_label: null,
  niche_color: null,
  ...over,
});

const AVATAR = "https://lh3.googleusercontent.com/a/an";
const withPage = row({
  page_id: "00000000-0000-4000-8000-000000000001",
  slug: "shop",
  status: "active",
  is_live: true,
  updated_at: "2026-11-29T10:00:00Z",
  social_page_id: "00000000-0000-4000-8000-000000000011",
  fullname: "Shop Đẹp",
  platform_type: "tiktok",
  holders: [{ user_id: "u1", fullname: "An", avatar_url: AVATAR }],
  niche: "Traffic",
  niche_label: "Giao thông",
  niche_color: "orange",
});
const withoutPage = row({
  social_page_id: "00000000-0000-4000-8000-000000000012",
  fullname: "Fanpage ABC",
  platform_type: "facebook",
  social_page_status: "inactive",
  holders: [{ user_id: "u2", fullname: "Bình", avatar_url: null }],
  niche: "Pet",
  niche_label: null,
  niche_color: "cyan",
});
const orphan = row({
  social_page_id: "00000000-0000-4000-8000-000000000013",
  fullname: "Không ai giữ",
  platform_type: "Facebook",
});

describe("filterAllRows (V2-24c)", () => {
  const rows = [withPage, withoutPage];

  it("filters by Linktree presence", () => {
    expect(filterAllRows(rows, "")).toEqual(rows);
    expect(filterAllRows(rows, "", { linktree: "with" })).toEqual([withPage]);
    expect(filterAllRows(rows, "", { linktree: "without" })).toEqual([
      withoutPage,
    ]);
  });

  it("searches name, platform, slug and holders without diacritics", () => {
    expect(filterAllRows(rows, "shop dep")).toEqual([withPage]);
    expect(filterAllRows(rows, "facebook")).toEqual([withoutPage]);
    expect(filterAllRows(rows, "binh")).toEqual([withoutPage]);
    expect(filterAllRows(rows, "binh", { linktree: "with" })).toEqual([]);
  });

  it("filters by holder, including social pages nobody holds", () => {
    const three = [withPage, withoutPage, orphan];
    expect(filterAllRows(three, "", { holder: ALL })).toEqual(three);
    expect(filterAllRows(three, "", { holder: "u1" })).toEqual([withPage]);
    expect(filterAllRows(three, "", { holder: "u2" })).toEqual([withoutPage]);
    expect(filterAllRows(three, "", { holder: NO_HOLDER })).toEqual([orphan]);
    expect(
      filterAllRows(three, "", { holder: "u1", linktree: "without" }),
    ).toEqual([]);
  });

  it("filters by platform case-insensitively, combined with the other filters", () => {
    const three = [withPage, withoutPage, orphan];
    expect(filterAllRows(three, "", { platform: "facebook" })).toEqual([
      withoutPage,
      orphan,
    ]);
    expect(filterAllRows(three, "", { platform: "tiktok" })).toEqual([
      withPage,
    ]);
    expect(
      filterAllRows(three, "", { platform: "facebook", holder: NO_HOLDER }),
    ).toEqual([orphan]);
    expect(filterAllRows(three, "abc", { platform: "facebook" })).toEqual([
      withoutPage,
    ]);
    expect(filterAllRows(three, "", { platform: "youtube" })).toEqual([]);
  });

  it("filters and searches by niche, combined with the other filters", () => {
    const three = [withPage, withoutPage, orphan];
    expect(filterAllRows(three, "", { niche: "Traffic" })).toEqual([withPage]);
    expect(filterAllRows(three, "", { niche: "Unknown" })).toEqual([orphan]);
    expect(
      filterAllRows(three, "", { niche: "Pet", platform: "facebook" }),
    ).toEqual([withoutPage]);
    expect(
      filterAllRows(three, "", { niche: "Pet", platform: "tiktok" }),
    ).toEqual([]);
    expect(
      filterAllRows(three, "", { niche: "Traffic", holder: NO_HOLDER }),
    ).toEqual([]);
    expect(filterAllRows(three, "giao thong")).toEqual([withPage]);
  });

  it("filters by social page status, anything but 'active' counting as inactive", () => {
    const unknown = row({
      social_page_id: "00000000-0000-4000-8000-000000000014",
      social_page_status: null,
    });
    const paused = row({
      social_page_id: "00000000-0000-4000-8000-000000000015",
      social_page_status: "paused",
    });
    const all = [withPage, withoutPage, orphan, unknown, paused];
    expect(filterAllRows(all, "")).toEqual(all);
    expect(filterAllRows(all, "", { status: "any" })).toEqual(all);
    expect(filterAllRows(all, "", { status: "active" })).toEqual([
      withPage,
      orphan,
    ]);
    expect(filterAllRows(all, "", { status: "inactive" })).toEqual([
      withoutPage,
      unknown,
      paused,
    ]);
    expect(
      filterAllRows(all, "", { status: "active", platform: "facebook" }),
    ).toEqual([orphan]);
    expect(
      filterAllRows(all, "", { status: "inactive", platform: "facebook" }),
    ).toEqual([withoutPage]);
    expect(
      filterAllRows(all, "", { status: "inactive", linktree: "with" }),
    ).toEqual([]);
    expect(filterAllRows(all, "abc", { status: "active" })).toEqual([]);
  });
});

describe("filterMineRows", () => {
  const mineRow = (over: Partial<MySocialPage>): MySocialPage => ({
    social_page_id: "00000000-0000-4000-8000-0000000000b1",
    fullname: null,
    platform_type: null,
    page_id: null,
    slug: null,
    status: null,
    is_live: null,
    niche: "Unknown",
    niche_label: null,
    niche_color: null,
    ...over,
  });
  const fb = mineRow({ fullname: "Fanpage", platform_type: "facebook" });
  const tt = mineRow({
    social_page_id: "b2",
    fullname: "Kênh",
    platform_type: "tiktok",
    slug: "kenh",
    niche: "Fitness",
  });

  it("combines search, platform and niche", () => {
    expect(filterMineRows([fb, tt], "")).toEqual([fb, tt]);
    expect(filterMineRows([fb, tt], "", { platform: "facebook" })).toEqual([
      fb,
    ]);
    expect(filterMineRows([fb, tt], "kenh", { platform: "facebook" })).toEqual(
      [],
    );
    expect(filterMineRows([fb, tt], "kenh", { platform: ALL })).toEqual([tt]);
    expect(filterMineRows([fb, tt], "", { niche: "Fitness" })).toEqual([tt]);
    expect(
      filterMineRows([fb, tt], "", { niche: "Fitness", platform: "facebook" }),
    ).toEqual([]);
  });
});

describe("platform options", () => {
  it("labels known platforms and shows unknown values as-is", () => {
    expect(platformLabel("facebook")).toBe("Facebook");
    expect(platformLabel("TIKTOK")).toBe("TikTok");
    expect(platformLabel("youtube")).toBe("YouTube");
    expect(platformLabel("x")).toBe("X");
    expect(platformLabel("Myspace")).toBe("Myspace");
  });

  it("lists distinct platforms sorted by label and always offers Facebook", () => {
    expect(
      platformOptions([
        { platform_type: "tiktok" },
        { platform_type: "TikTok" },
        { platform_type: null },
      ]),
    ).toEqual([
      { value: "facebook", label: "Facebook" },
      { value: "tiktok", label: "TikTok" },
    ]);
  });
});

describe("niches", () => {
  it("lists distinct niches with their style, sorted by label", () => {
    const options = nicheOptions([
      withPage,
      withoutPage,
      orphan,
      { ...orphan, niche: "Unknown" },
    ]);
    expect(options.map(({ value, label }) => ({ value, label }))).toEqual([
      { value: "Traffic", label: "Giao thông" },
      { value: "Pet", label: "Pet" },
      { value: "Unknown", label: "Unknown" },
    ]);
    expect(options[1].className).toContain("bg-cyan-100");
  });

  it("renders the badge with the palette classes, falling back to stone", () => {
    const tag = renderToStaticMarkup(<NicheTag row={withPage} />);
    expect(tag).toContain("bg-orange-100 text-orange-700");
    expect(tag).toContain("Giao thông");
    expect(tag).toContain("<svg");
    expect(
      renderToStaticMarkup(
        <NicheTag row={{ niche: "Mới", niche_color: "nope" }} />,
      ),
    ).toContain("bg-stone-100");
  });
});

describe("holderOptions", () => {
  it("lists distinct holders sorted by name in Vietnamese order, unnamed last", () => {
    const h = (user_id: string, fullname: string | null) => ({
      user_id,
      fullname,
      avatar_url: null,
    });
    const rows = [
      row({ holders: [h("1", "Đức"), h("2", "Bình")] }),
      row({
        holders: [h("2", "Bình"), h("3", null), h("4", "Dũng"), h("5", "An")],
      }),
    ];
    expect(holderOptions(rows).map((x) => x.user_id)).toEqual([
      "5",
      "2",
      "4",
      "1",
      "3",
    ]);
  });
});

describe("holderOptions, active users", () => {
  const h = (user_id: string, fullname: string, active?: boolean) => ({
    user_id,
    fullname,
    avatar_url: null,
    ...(active === undefined ? {} : { active }),
  });

  it("offers only active holders once the database returns `active` (missing counts as inactive)", () => {
    const rows = [
      row({ holders: [h("1", "An", true), h("2", "Bình", false)] }),
      row({ holders: [h("3", "Chi"), h("4", "Dũng", true)] }),
    ];
    expect(holderOptions(rows).map((x) => x.user_id)).toEqual(["1", "4"]);
  });

  it("offers every holder when no holder has the field (older database)", () => {
    const rows = [row({ holders: [h("2", "Bình"), h("1", "An")] })];
    expect(holderOptions(rows).map((x) => x.user_id)).toEqual(["1", "2"]);
  });

  it("still lists an inactive holder on the row, muted", () => {
    const out = renderToStaticMarkup(
      <SocialPagePicker
        mine={[]}
        all={[
          row({
            platform_type: "facebook",
            holders: [h("1", "An", true), h("2", "Cũ Nghỉ", false)],
          }),
        ]}
      />,
    );
    expect(out).toContain("Cũ Nghỉ");
    expect(out).toContain('title="Người dùng không hoạt động"');
  });
});

describe("paginate", () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);

  it("splits rows into pages of 20", () => {
    expect(PAGE_SIZE).toBe(20);
    expect(paginate(rows, 1)).toMatchObject({ page: 1, pages: 3, total: 45 });
    expect(paginate(rows, 1).items).toEqual(rows.slice(0, 20));
    expect(paginate(rows, 2).items).toEqual(rows.slice(20, 40));
    expect(paginate(rows, 3).items).toEqual(rows.slice(40));
  });

  it("clamps the page into range and handles an empty list", () => {
    expect(paginate(rows, 9).page).toBe(3);
    expect(paginate(rows, 0).page).toBe(1);
    expect(paginate(rows, Number.NaN).page).toBe(1);
    expect(paginate([], 2)).toEqual({ page: 1, pages: 1, total: 0, items: [] });
    expect(paginate(rows.slice(0, 20), 2)).toMatchObject({ page: 1, pages: 1 });
  });
});

describe("avatars", () => {
  it("accepts only absolute http(s) URLs", () => {
    expect(safeAvatarUrl("https://lh3.googleusercontent.com/a/x=s96-c")).toBe(
      "https://lh3.googleusercontent.com/a/x=s96-c",
    );
    expect(safeAvatarUrl("http://example.com/a.png")).toBe(
      "http://example.com/a.png",
    );
    expect(safeAvatarUrl("javascript:alert(1)")).toBeNull();
    expect(safeAvatarUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeAvatarUrl("data:image/svg+xml,<svg/>")).toBeNull();
    expect(safeAvatarUrl("/relative.png")).toBeNull();
    expect(safeAvatarUrl("")).toBeNull();
    expect(safeAvatarUrl(null)).toBeNull();
  });

  it("builds initials from the first and last words", () => {
    expect(initials("Nguyễn Văn Đức")).toBe("NĐ");
    expect(initials("bình")).toBe("B");
    expect(initials("  ")).toBe("?");
    expect(initials(null)).toBe("?");
  });

  it("renders the image without a referrer, or initials when the URL is missing or unsafe", () => {
    const img = renderToStaticMarkup(
      <DashboardAvatar name="An Lê" url={AVATAR} />,
    );
    expect(img).toContain(`src="${AVATAR}"`);
    expect(img).toContain('alt=""');
    expect(img).toMatch(/referrer[pP]olicy="no-referrer"/);
    expect(img).toContain('loading="lazy"');

    for (const url of [
      null,
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
    ]) {
      const out = renderToStaticMarkup(<DashboardAvatar name="An Lê" url={url} />);
      expect(out).not.toContain("<img");
      expect(out).toContain(">AL<");
    }
  });
});

describe("SocialPagePicker, Tất cả Linktree", () => {
  const fbWithPage = { ...withPage, platform_type: "facebook" };
  const html = renderToStaticMarkup(
    <SocialPagePicker
      mine={[]}
      all={[fbWithPage, withoutPage]}
      initialStatus="any"
    />,
  );

  it("offers Mở trang (new tab) for a published page only", () => {
    const open = html.match(/<a [^>]*>Mở trang/)?.[0] ?? "";
    expect(open).toContain('href="/shop"');
    expect(open).toContain('target="_blank"');
    expect(open).toContain('rel="noreferrer"');
    const draftOnly = renderToStaticMarkup(
      <SocialPagePicker
        mine={[]}
        all={[{ ...fbWithPage, is_live: false }]}
        initialStatus="any"
      />,
    );
    expect(draftOnly).not.toContain("Mở trang");
  });

  it("links a Linktree to its editor and a social page without one to the create form", () => {
    expect(html).toContain('href="/dashboard/shop"');
    expect(html).toContain("Chỉnh sửa");
    expect(html).not.toContain('href="/?page=');
    expect(html).toContain("Chưa có Linktree");
    expect(html).toContain(
      'href="/?social=00000000-0000-4000-8000-000000000012"',
    );
    expect(html).toContain("Tạo Linktree");
  });

  it("shows the hidden badge, the holders with avatars and the filters", () => {
    expect(html).toContain("Đang ẩn");
    expect(html).toContain("Bình");
    expect(html).toContain(`src="${AVATAR}"`);
    expect(html).toContain(">B<"); // Bình has no avatar: initials.
    expect(html).toContain("Có Linktree");
    expect(html).toContain("Chưa có");
    expect(html).toContain('aria-label="Lọc theo người giữ"');
    expect(html).toContain("Tất cả người dùng");
    expect(html).toContain('aria-label="Lọc theo nền tảng"');
    expect(html).toContain("2 kết quả");
    expect(html).toContain('aria-label="Lọc theo niche"');
    expect(html).toContain("Tất cả niche");
    expect(html).toContain('aria-label="Lọc theo trạng thái trang"');
    expect(html).toContain("Tất cả trạng thái");
    expect(html).toContain("bg-cyan-100");
    expect(html).not.toContain("Trang trước");
  });

  it("opens on Facebook and hints at the platform filter when it hides every match", () => {
    const out = renderToStaticMarkup(
      <SocialPagePicker mine={[]} all={[withPage]} />,
    );
    expect(out).toContain("Facebook");
    expect(out).not.toContain("/shop");
    expect(out).toContain("Không có trang Facebook phù hợp.");
    expect(out).toContain("Đổi bộ lọc nền tảng");
  });

  it("opens on active social pages only", () => {
    const out = renderToStaticMarkup(
      <SocialPagePicker mine={[]} all={[fbWithPage, withoutPage]} />,
    );
    expect(out).toContain("Đang hoạt động");
    expect(out).toContain("/shop");
    expect(out).not.toContain("Fanpage ABC");
    expect(out).not.toContain("Đang ẩn");
    expect(out).toContain("1 kết quả");
    expect(out).not.toContain("Đổi bộ lọc trạng thái");
  });

  it("hints at the status filter when it hides every match", () => {
    const out = renderToStaticMarkup(
      <SocialPagePicker mine={[]} all={[withoutPage]} />,
    );
    expect(out).not.toContain("Fanpage ABC");
    expect(out).toContain("Không có trang đang hoạt động phù hợp.");
    expect(out).toContain("Đổi bộ lọc trạng thái");
    expect(out).not.toContain("Đổi bộ lọc nền tảng");
  });

  it("lists only inactive social pages, with the hidden badge, when asked", () => {
    const out = renderToStaticMarkup(
      <SocialPagePicker
        mine={[]}
        all={[fbWithPage, withoutPage]}
        initialStatus="inactive"
      />,
    );
    expect(out).toContain("Không hoạt động");
    expect(out).toContain("Fanpage ABC");
    expect(out).toContain("Đang ẩn");
    expect(out).not.toContain("/shop");
  });

  it("paginates by 20 rows", () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      row({
        social_page_id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        fullname: `Trang ${i}`,
        platform_type: "facebook",
      }),
    );
    const out = renderToStaticMarkup(<SocialPagePicker mine={[]} all={many} />);
    expect(out.match(/Tạo Linktree/g)).toHaveLength(20);
    expect(out).toContain("45 kết quả");
    expect(out.replaceAll("<!-- -->", "")).toContain("Trang 1 / 3");
    expect(out).toMatch(
      /<button(?=[^>]*aria-label="Trang trước")(?=[^>]*disabled="")/,
    );
    expect(out).not.toMatch(
      /<button(?=[^>]*aria-label="Trang sau")(?=[^>]*disabled="")/,
    );
  });
});
