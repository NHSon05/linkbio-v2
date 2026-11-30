import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(auth)/login/actions", () => ({ signOut: vi.fn() }));

import type { AnyLinktree } from "@/lib/pages";
import { filterAllRows, SocialPagePicker } from "./picker";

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
  ...over,
});

const withPage = row({
  page_id: "00000000-0000-4000-8000-000000000001",
  slug: "shop",
  status: "active",
  is_live: true,
  updated_at: "2026-11-29T10:00:00Z",
  social_page_id: "00000000-0000-4000-8000-000000000011",
  fullname: "Shop Đẹp",
  platform_type: "tiktok",
  holders: [{ user_id: "u1", fullname: "An" }],
});
const withoutPage = row({
  social_page_id: "00000000-0000-4000-8000-000000000012",
  fullname: "Fanpage ABC",
  platform_type: "facebook",
  social_page_status: "inactive",
  holders: [{ user_id: "u2", fullname: "Bình" }],
});

describe("filterAllRows (V2-24c)", () => {
  it("filters by Linktree presence", () => {
    const rows = [withPage, withoutPage];
    expect(filterAllRows(rows, "", "any")).toEqual(rows);
    expect(filterAllRows(rows, "", "with")).toEqual([withPage]);
    expect(filterAllRows(rows, "", "without")).toEqual([withoutPage]);
  });

  it("searches name, platform, slug and holders without diacritics", () => {
    const rows = [withPage, withoutPage];
    expect(filterAllRows(rows, "shop dep", "any")).toEqual([withPage]);
    expect(filterAllRows(rows, "facebook", "any")).toEqual([withoutPage]);
    expect(filterAllRows(rows, "binh", "any")).toEqual([withoutPage]);
    expect(filterAllRows(rows, "binh", "with")).toEqual([]);
  });
});

describe("SocialPagePicker, Tất cả Linktree", () => {
  const html = renderToStaticMarkup(
    <SocialPagePicker mine={[]} all={[withPage, withoutPage]} />,
  );

  it("links a Linktree to its editor and a social page without one to the create form", () => {
    expect(html).toContain("/shop");
    expect(html).toContain("Mở trình chỉnh sửa");
    expect(html).toContain("Chưa có Linktree");
    expect(html).toContain(
      'href="/?social=00000000-0000-4000-8000-000000000012"',
    );
    expect(html).toContain("Tạo Linktree");
  });

  it("shows the hidden badge, the holders and the Linktree filter", () => {
    expect(html).toContain("Đang ẩn");
    expect(html).toContain("Bình");
    expect(html).toContain("Có Linktree");
    expect(html).toContain("Chưa có");
  });
});
