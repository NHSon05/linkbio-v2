import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(dashboard)/actions", () => ({ uploadImage: vi.fn() }));

import { pageViewFromConfig } from "@/lib/schemas/to-v2";
import { ElementList, libraryType } from "./elements";

const draft = pageViewFromConfig(
  {
    schemaVersion: 1,
    template: "classic",
    profile: { title: "Shop", socials: [] },
    blocks: [
      { id: "b1", type: "link", text: "Mua ngay", url: "https://x.vn" },
      { id: "old", type: "mystery" },
    ],
    layout: { main: { blocks: ["b1", "old"] } },
  },
  "shop",
);

const render = (selected: string | null) =>
  renderToStaticMarkup(
    <ElementList
      draft={draft}
      update={() => {}}
      locked={false}
      selected={selected}
      onSelect={() => {}}
    />,
  );

describe("ElementList (V2-57/58)", () => {
  it("lists every element in order with a labelled drag handle and the 14-type library", () => {
    const html = render(null);
    const rows = [...html.matchAll(/data-element-id="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(rows).toEqual(draft.elements.map((el) => el.id));
    expect(html).toContain('aria-label="Kéo để sắp xếp Mua ngay"');
    expect(html).toContain('aria-label="Đưa Mua ngay lên"');
    expect(html.match(/aria-label="Thêm [^"]+"/g)).toHaveLength(14);
    // profile and social-links are already on the page: their library entries are disabled.
    expect(html).toMatch(/disabled=""[^>]*aria-label="Thêm Hồ sơ"/);
  });

  it("shows a legacy element read-only with an explanation and a delete button", () => {
    const html = render("old");
    expect(html).toContain("Khối này thuộc mẫu cũ");
    expect(html).toContain('aria-label="Xóa Khối cũ"');
    expect(html).not.toContain('aria-label="Ẩn Khối cũ"');
  });

  it("edits an open element through the registry fields", () => {
    const html = render("b1");
    expect(html).toContain("Chữ trên nút");
    expect(html).toContain("Dòng phụ (kiểu Bento)");
    expect(html).toContain('value="https://x.vn"');
  });
});

describe("libraryType (V2-58, review L7)", () => {
  const item = (current: Record<string, unknown> | undefined) => ({
    data: { current },
  });

  it("reads the chip type from dnd-kit data, never from the id", () => {
    expect(libraryType(item({ library: "text" }))).toBe("text");
    // An element row whose id looks like a chip id is still an element.
    expect(
      libraryType({ id: "library:text", ...item({ sortable: {} }) } as never),
    ).toBeUndefined();
    expect(libraryType(null)).toBeUndefined();
  });

  it("answers undefined for unknown or inherited type names", () => {
    for (const library of ["foo", "legacy", "constructor", "__proto__", 1])
      expect(libraryType(item({ library }))).toBeUndefined();
  });

  it("renders a page whose element ids look like library chips", () => {
    const page = {
      ...draft,
      elements: [{ ...draft.elements[0], id: "library:foo" }],
    };
    const html = renderToStaticMarkup(
      <ElementList
        draft={page}
        update={() => {}}
        locked={false}
        selected="library:foo"
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('data-element-id="library:foo"');
  });
});
