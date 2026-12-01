import { describe, expect, it } from "vitest";
import {
  ELEMENT_TYPES,
  PageConfigV2Schema,
  type Element,
} from "@/lib/schemas/page-v2";
import {
  addElement,
  canAdd,
  draftProblem,
  headerLength,
  limitProblem,
  moveElement,
  newElementId,
  removeElement,
  reorderElements,
  toggleVisible,
} from "./list";

const el = (id: string, type: Element["type"] = "divider"): Element =>
  ({ id, type, props: {}, styles: {}, visible: true }) as Element;
const ids = (list: Element[]) => list.map((e) => e.id);
const page = (elements: unknown[], extra: object = {}) => ({
  schemaVersion: 2,
  presetId: "classic",
  styleId: "light",
  profile: { title: "Shop" },
  elements,
  ...extra,
});

describe("element list operations (V2-57)", () => {
  it("makes el- + 12 hex ids that never repeat an existing one", () => {
    expect(newElementId([])).toMatch(/^el-[0-9a-f]{12}$/);
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) seen.add(newElementId(seen));
    expect(seen.size).toBe(2000);
  });

  it("adds any library type with registry props, at the end or at an index", () => {
    let list = [el("a"), el("b")];
    for (const type of ELEMENT_TYPES) {
      const { list: next, id } = addElement(list, type, 1);
      expect(id).toMatch(/^el-[0-9a-f]{12}$/);
      expect(next[1]).toMatchObject({ id, type, visible: true });
      expect(PageConfigV2Schema.safeParse(page(next)).success).toBe(true);
    }
    const { list: end, id } = addElement(list, "text");
    expect(ids(end)).toEqual(["a", "b", id]);
    list = end;
    expect(ids(addElement(list, "text", 99).list).at(-1)).not.toBe(id);
  });

  it("refuses a second profile/social-links/catalog and the 101st element", () => {
    const list = [el("p", "profile")];
    expect(canAdd(list, "profile")).toBe(false);
    expect(addElement(list, "profile").list).toBe(list);
    expect(canAdd(list, "social-links")).toBe(true);
    const full = Array.from({ length: 100 }, (_, i) => el("e" + i));
    expect(addElement(full, "text").id).toBeUndefined();
  });

  it("removes, moves and reorders without touching other elements", () => {
    const list = [el("a"), el("b"), el("c")];
    expect(ids(removeElement(list, "b"))).toEqual(["a", "c"]);
    expect(ids(moveElement(list, "b", -1))).toEqual(["b", "a", "c"]);
    expect(ids(moveElement(list, "b", 1))).toEqual(["a", "c", "b"]);
    expect(moveElement(list, "a", -1)).toBe(list);
    expect(moveElement(list, "c", 1)).toBe(list);
    expect(ids(reorderElements(list, 0, 2))).toEqual(["b", "c", "a"]);
    expect(ids(reorderElements(list, 2, 0))).toEqual(["c", "a", "b"]);
    expect(reorderElements(list, 0, -1)).toBe(list);
    expect(ids(list)).toEqual(["a", "b", "c"]);
  });

  it("counts the leading profile/social-links as the header, in either order", () => {
    expect(
      headerLength([el("p", "profile"), el("s", "social-links"), el("a")]),
    ).toBe(2);
    expect(headerLength([el("s", "social-links"), el("p", "profile")])).toBe(2);
    // Moved below other content: not a header any more.
    expect(headerLength([el("a"), el("p", "profile")])).toBe(0);
    expect(headerLength([])).toBe(0);
  });

  it("toggles visible, but a legacy element stays hidden", () => {
    const legacy = {
      id: "old",
      type: "legacy",
      props: { block: { id: "old", type: "events" } },
      styles: {},
      visible: false,
    } as Element;
    const list = toggleVisible([el("a"), legacy], "a");
    expect(list[0].visible).toBe(false);
    expect(toggleVisible(list, "a")[0].visible).toBe(true);
    expect(toggleVisible(list, "old")[1].visible).toBe(false);
  });
});

describe("save validation (V2-57)", () => {
  it("names the 100-element and 500-product caps in Vietnamese", () => {
    const many = Array.from({ length: 101 }, (_, i) => el("e" + i));
    expect(limitProblem({ elements: many })).toMatch(/101 phần tử, tối đa 100/);
    const products = Array.from({ length: 501 }, (_, i) => ({ id: "p" + i }));
    expect(limitProblem({ catalog: { products } })).toMatch(
      /501 sản phẩm, tối đa 500/,
    );
    expect(limitProblem({ elements: "x".repeat(200) })).toBeNull();
    expect(draftProblem(page(many))).toMatch(/tối đa 100/);
  });

  it("accepts a valid page and rejects bad elements and unsafe URLs", () => {
    expect(draftProblem(page([el("a", "profile"), el("b")]))).toBeNull();
    expect(draftProblem(page([{ ...el("x"), type: "script" }]))).toMatch(
      /không hợp lệ/,
    );
    expect(
      draftProblem(
        page([{ ...el("x", "button"), props: { url: "javascript:alert(1)" } }]),
      ),
    ).toMatch(/http\(s\)/);
    expect(draftProblem(page([el("a"), el("a")]))).toMatch(/trùng/);
    expect(
      draftProblem(page([{ ...el("x", "text"), props: { html: "<b>" } }])),
    ).not.toBeNull();
    expect(draftProblem(null)).not.toBeNull();
  });
});
