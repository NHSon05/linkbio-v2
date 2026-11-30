import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(dashboard)/actions", () => ({ uploadImage: vi.fn() }));

import { pageViewFromConfig } from "@/lib/schemas/to-v2";
import { ElementList } from "./elements";

const draft = pageViewFromConfig(
  {
    schemaVersion: 1,
    template: "classic",
    profile: {
      title: "Shop",
      subtitle: "Đồ công nghệ",
      socials: [{ type: "facebook", url: "https://facebook.com/shop" }],
    },
    blocks: [
      { id: "b1", type: "link", text: "Mua ngay", url: "https://x.vn" },
      { id: "old", type: "mystery" },
    ],
    layout: { main: { blocks: ["b1", "old"] } },
  },
  "shop",
);

const render = (page = draft, selected: string | null = null) =>
  renderToStaticMarkup(
    <ElementList
      draft={page}
      update={() => {}}
      locked={false}
      selected={selected}
      onSelect={() => {}}
    />,
  );
const cardIds = (html: string) =>
  [...html.matchAll(/data-element-id="([^"]+)"/g)].map((m) => m[1]);

describe("ElementList (V2-57/58, Linktree-style)", () => {
  it("puts the leading profile and social links in the header, the rest in cards", () => {
    expect(draft.elements.slice(0, 2).map((e) => e.type)).toEqual([
      "profile",
      "social-links",
    ]);
    const html = render();
    expect(cardIds(html)).toEqual(draft.elements.slice(2).map((el) => el.id));
    expect(html).toContain('aria-label="Sửa Tên"');
    expect(html).toContain("Shop");
    expect(html).toContain('aria-label="Sửa Mô tả ngắn"');
    expect(html).toContain('aria-label="Sửa mạng xã hội"');
    expect(html).toMatch(
      /role="switch"[^>]*aria-checked="true"[^>]*aria-label="Hiện\/Ẩn Mạng xã hội"/,
    );
    // One "+ Thêm" button, no chip grid.
    expect(html).not.toContain('aria-label="Thêm Hồ sơ"');
    expect(html).toMatch(/<button[^>]*>.*?Thêm<\/button>/);
  });

  it("shows a card with drag handle, in-place title and link, switch and move/delete actions", () => {
    const html = render();
    expect(html).toContain('aria-label="Kéo để sắp xếp Mua ngay"');
    expect(html).toContain('aria-label="Sửa Chữ trên nút"');
    expect(html).toContain('aria-label="Sửa Liên kết"');
    expect(html).toContain("https://x.vn");
    expect(html).toContain('aria-label="Hiện/Ẩn Mua ngay"');
    // The first card can't move up into the header.
    expect(html).toMatch(/disabled=""[^>]*aria-label="Đưa Mua ngay lên"/);
    expect(html).toContain('aria-label="Đưa Mua ngay xuống"');
    expect(html).toContain('aria-label="Xóa Mua ngay"');
    expect(html).toContain("Thêm tùy chọn");
    // The other fields stay behind "Thêm tùy chọn" until it is opened.
    expect(html).not.toContain("Dòng phụ (kiểu Bento)");
  });

  it("shows a legacy element read-only with an explanation and a delete button", () => {
    const html = render();
    expect(html).toContain("Khối này thuộc mẫu cũ");
    expect(html).toContain('aria-label="Xóa Khối cũ"');
    expect(html).not.toContain('aria-label="Hiện/Ẩn Khối cũ"');
  });

  it("shows profile/social-links moved below other content as normal cards", () => {
    const [profile, social, ...rest] = draft.elements;
    const page = { ...draft, elements: [...rest, social, profile] };
    const html = render(page);
    expect(cardIds(html)).toEqual(page.elements.map((el) => el.id));
    expect(html).toContain('aria-label="Hiện/Ẩn Mạng xã hội"');
    expect(html).toContain('aria-label="Kéo để sắp xếp Hồ sơ"');
    // The header still edits the profile data.
    expect(html).toContain('aria-label="Sửa Tên"');
  });

  it("renders a page whose element ids look like anything", () => {
    const page = {
      ...draft,
      elements: [{ ...draft.elements[2], id: "library:foo" }],
    };
    expect(render(page, "library:foo")).toContain(
      'data-element-id="library:foo"',
    );
  });
});
