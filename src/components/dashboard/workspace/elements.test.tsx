import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(dashboard)/actions", () => ({ uploadImage: vi.fn() }));

import { pageViewFromConfig } from "@/lib/schemas/to-v2";
import { ContentPage, type ContentTab } from "./content";
import { UploadPage } from "./image-field";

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

const render = (
  page = draft,
  selected: string | null = null,
  tab: ContentTab = "links",
) =>
  renderToStaticMarkup(
    <UploadPage value="00000000-0000-4000-8000-000000000001">
      <ContentPage
        draft={page}
        update={() => {}}
        locked={false}
        landingUrl="https://linkbio.test"
        tab={tab}
        onTab={() => {}}
        selected={selected}
        onSelect={() => {}}
      />
    </UploadPage>,
  );
const cardIds = (html: string) =>
  [...html.matchAll(/data-element-id="([^"]+)"/g)].map((m) => m[1]);

describe("Content page: ElementList (V2-57/58, Linktree-style)", () => {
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
    // Social quick-add: Facebook is added (edit), Instagram and TikTok always show "+" (add), other platforms
    // only once they have a link, and "+" lists them all.
    expect(html).toContain('aria-label="Sửa Facebook"');
    expect(html).toContain('aria-label="Thêm Instagram"');
    expect(html).toContain('aria-label="Thêm TikTok"');
    expect(html).not.toContain('aria-label="Thêm WhatsApp"');
    expect(html).not.toContain('aria-label="Thêm YouTube"');
    const withYoutube = structuredClone(draft);
    withYoutube.profile.socials.push({
      type: "youtube",
      url: "https://youtube.com/@shop",
    });
    expect(render(withYoutube)).toContain('aria-label="Sửa YouTube"');
    expect(html).toContain('aria-label="Thêm biểu tượng mạng xã hội"');
    expect(html).toMatch(
      /role="switch"[^>]*aria-checked="true"[^>]*aria-label="Hiện\/Ẩn Mạng xã hội"/,
    );
    // One "+ Thêm" button, no chip grid, and "Thêm bộ sưu tập".
    expect(html).not.toContain('aria-label="Thêm Hồ sơ"');
    expect(html).toMatch(/<button[^>]*>.*?Thêm<\/button>/);
    expect(html).toMatch(/<button[^>]*>.*?Thêm bộ sưu tập<\/button>/);
  });

  it("shows the link in place and keeps its custom label in the card options", () => {
    const html = render();
    expect(html).toContain('aria-label="Kéo để sắp xếp Mua ngay"');
    expect(html).not.toContain('aria-label="Sửa Chữ trên nút"');
    expect(html).toContain('aria-label="Sửa Liên kết"');
    expect(html).toContain("https://x.vn");
    expect(html).toContain('aria-label="Hiện/Ẩn Mua ngay"');
    // Cards move by dragging the handle (mouse or keyboard); no up/down arrows.
    expect(html).not.toContain('aria-label="Đưa Mua ngay lên"');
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

  it("shows the Links | Shop tabs, the Links tab first", () => {
    const html = render();
    expect(html).toContain('role="tablist"');
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Liên kết/);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="false"[^>]*>Cửa hàng/);
    expect(html).not.toContain("Danh sách sản phẩm");
  });

  it("shows the affiliate products and categories in the Shop tab", () => {
    const html = render(draft, null, "shop");
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Cửa hàng/);
    expect(html).toContain("Danh sách sản phẩm");
    expect(html).toContain("Thêm danh mục");
    expect(html).not.toContain('aria-label="Các phần tử của trang"');
  });

  it("shows the empty state when the Links tab has no cards", () => {
    const html = render({ ...draft, elements: draft.elements.slice(0, 2) });
    expect(cardIds(html)).toEqual([]);
    expect(html).toContain("Chưa có liên kết nào");
    expect(html).toContain("Thêm liên kết để bắt đầu.");
    expect(render()).not.toContain("Chưa có liên kết nào");
  });

  it("shows a collection card with title, layouts, its cards, drop zone and actions", () => {
    const [profile, social, button] = draft.elements;
    const collection = {
      id: "col-1",
      type: "collection" as const,
      props: { title: "Ưu đãi", layout: "grid" as const },
      styles: {},
      visible: true,
      children: [button as Extract<typeof button, { type: "button" }>],
    };
    const loose = { ...button, id: "b2" };
    const html = render({
      ...draft,
      elements: [profile, social, collection, loose],
    });
    expect(cardIds(html)).toEqual(["col-1", "b1", "b2"]);
    expect(html).toContain('aria-label="Sửa Tiêu đề bộ sưu tập"');
    expect(html).toContain("Ưu đãi");
    expect(html).toContain('aria-label="Bố cục bộ sưu tập “Ưu đãi”"');
    expect(html).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>.*?Lưới/);
    expect(html).toContain(
      'aria-label="Các phần tử trong bộ sưu tập “Ưu đãi”"',
    );
    expect(html).toContain("Thêm hoặc kéo liên kết vào bộ sưu tập này");
    expect(html).toContain('aria-label="Thêm vào bộ sưu tập “Ưu đãi”"');
    expect(html).toContain('aria-label="Tùy chọn bộ sưu tập “Ưu đãi”"');
    expect(html).toContain('aria-label="Thu gọn bộ sưu tập “Ưu đãi”"');
    // Non-drag alternatives: the child goes out, the top-level card goes in.
    expect(html).toContain(
      'aria-label="Đưa Mua ngay ra ngoài bộ sưu tập “Ưu đãi”"',
    );
    expect(html).toContain('aria-label="Chuyển Mua ngay vào bộ sưu tập…"');
    // A child has no "Bố cục" (the collection's layout applies) and can't move into another collection.
    expect(
      html.match(/aria-label="Chuyển Mua ngay vào bộ sưu tập…"/g),
    ).toHaveLength(1);
  });
});
