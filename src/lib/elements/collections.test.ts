import { describe, expect, it } from "vitest";
import {
  CHILD_TYPES,
  ELEMENT_TYPES,
  PageConfigV2Schema,
  type Element,
} from "@/lib/schemas/page-v2";
import { toV2 } from "@/lib/schemas/to-v2";
import {
  addCollection,
  addElement,
  canAdd,
  countElements,
  draftProblem,
  insertElement,
  limitProblem,
  locate,
  moveElement,
  moveTo,
  removeElement,
  toggleVisible,
} from "./list";

const el = (id: string, type: Element["type"] = "divider"): Element =>
  ({ id, type, props: {}, styles: {}, visible: true }) as Element;
const col = (id: string, children: Element[] = []): Element =>
  ({
    id,
    type: "collection",
    props: { title: "", layout: "list" },
    styles: {},
    visible: true,
    children,
  }) as Element;
const kids = (list: Element[], id: string) => {
  const c = list.find((e) => e.id === id);
  return c?.type === "collection" ? c.children.map((e) => e.id) : undefined;
};
const ids = (list: Element[]) => list.map((e) => e.id);
const page = (elements: unknown[]) => ({
  schemaVersion: 2,
  presetId: "classic",
  styleId: "light",
  profile: { title: "Shop" },
  elements,
});

describe("collections: list operations", () => {
  it("adds an empty List collection at an index, and elements into it", () => {
    const { list, id } = addCollection([el("p", "profile"), el("a")], 1);
    expect(ids(list)).toEqual(["p", id, "a"]);
    expect(list[1]).toMatchObject({
      type: "collection",
      props: { title: "", layout: "list" },
      children: [],
    });
    const added = addElement(list, "button", 0, id);
    expect(kids(added.list, id!)).toEqual([added.id]);
    const second = addElement(added.list, "text", 0, id);
    expect(kids(second.list, id!)).toEqual([second.id, added.id]);
    expect(PageConfigV2Schema.safeParse(page(second.list)).success).toBe(true);
  });

  it("allows every child type into a collection, never collection/profile/social-links", () => {
    const list = [col("c")];
    for (const type of ELEMENT_TYPES)
      expect(canAdd(list, type, "c")).toBe(
        (CHILD_TYPES as string[]).includes(type),
      );
    expect(CHILD_TYPES).not.toContain("profile");
    expect(CHILD_TYPES).not.toContain("social-links");
    expect(addElement(list, "profile", 0, "c").list).toBe(list);
    // Not a collection: nothing to add into.
    expect(addElement([el("a")], "text", 0, "a").id).toBeUndefined();
  });

  it("counts children towards the 100-element cap", () => {
    const full = [
      col(
        "c",
        Array.from({ length: 99 }, (_, i) => el("k" + i)),
      ),
    ];
    expect(countElements(full)).toBe(100);
    expect(canAdd(full, "text")).toBe(false);
    expect(addCollection(full).id).toBeUndefined();
    expect(addElement(full, "text", 0, "c").id).toBeUndefined();
    expect(limitProblem({ elements: [...full, el("x")] })).toMatch(
      /101 phần tử, tối đa 100/,
    );
    expect(draftProblem(page([...full, el("x")]))).toMatch(/101 phần tử/);
    expect(PageConfigV2Schema.safeParse(page(full)).success).toBe(true);
  });

  it("makes ids unique across children and counts single types inside collections", () => {
    const list = [col("c", [el("k1")]), el("a")];
    for (let i = 0; i < 50; i++) {
      const { id } = addElement(list, "text");
      expect(id).not.toBe("k1");
    }
    expect(canAdd([col("c", [el("cat", "catalog")])], "catalog")).toBe(false);
    expect(draftProblem(page([col("c", [el("a")]), el("a")]))).toMatch(
      /Mã phần tử bị trùng/,
    );
    expect(draftProblem(page([el("a"), col("a")]))).toMatch(/trùng/);
  });

  it("moves inside a collection, between containers, and refuses nesting", () => {
    const list = [col("c", [el("k1"), el("k2")]), el("a"), col("d")];
    // Inside: arrayMove semantics.
    expect(kids(moveTo(list, "k1", "c", 1), "c")).toEqual(["k2", "k1"]);
    expect(kids(moveElement(list, "k2", -1), "c")).toEqual(["k2", "k1"]);
    expect(moveElement(list, "k1", -1)).toEqual(list);
    // Top level → collection, before the target index.
    const into = moveTo(list, "a", "c", 1);
    expect(ids(into)).toEqual(["c", "d"]);
    expect(kids(into, "c")).toEqual(["k1", "a", "k2"]);
    // Collection → top level, and collection → other collection.
    const out = moveTo(list, "k2", null, 1);
    expect(ids(out)).toEqual(["c", "k2", "a", "d"]);
    expect(kids(out, "c")).toEqual(["k1"]);
    expect(kids(moveTo(list, "k1", "d", 0), "d")).toEqual(["k1"]);
    // No nested collections, profile or social links; unknown targets change nothing.
    expect(moveTo(list, "d", "c", 0)).toBe(list);
    const head = [el("p", "profile"), ...list];
    expect(moveTo(head, "p", "c", 0)).toBe(head);
    expect(moveTo(list, "a", "a", 0)).toBe(list);
    expect(moveTo(list, "zz", "c", 0)).toBe(list);
    expect(locate(into, "a")).toEqual({ parent: "c", index: 1 });
  });

  it("toggles a child's visibility", () => {
    const list = toggleVisible([col("c", [el("k1")])], "k1");
    expect(list[0].type === "collection" && list[0].children[0].visible).toBe(
      false,
    );
  });

  it("deletes a collection with its children, and undo puts everything back", () => {
    const c = col("c", [el("k1"), el("k2")]);
    const list = [el("a"), c, el("b")];
    const place = locate(list, "c")!;
    const removed = removeElement(list, "c");
    expect(ids(removed)).toEqual(["a", "b"]);
    expect(countElements(removed)).toBe(2);
    const back = insertElement(removed, c, place);
    expect(back).toEqual(list);
    // Undo after the ids were taken again changes nothing.
    expect(insertElement(back, c, place)).toBe(back);
  });

  it("deletes a child, and undo restores it in its collection (or the top level when the collection is gone)", () => {
    const list = [col("c", [el("k1"), el("k2")])];
    const place = locate(list, "k2")!;
    const k2 = el("k2");
    const removed = removeElement(list, "k2");
    expect(kids(removed, "c")).toEqual(["k1"]);
    expect(kids(insertElement(removed, k2, place), "c")).toEqual(["k1", "k2"]);
    expect(ids(insertElement([], k2, place))).toEqual(["k2"]);
  });
});

describe("collections: schema", () => {
  it("accepts collections in every layout and fills defaults", () => {
    for (const layout of ["list", "grid", "carousel", "showcase"]) {
      const parsed = PageConfigV2Schema.parse(
        page([
          {
            id: "c",
            type: "collection",
            props: { title: "", layout },
            children: [{ id: "k", type: "button", props: { text: "x" } }],
          },
        ]),
      );
      expect(parsed.elements[0]).toMatchObject({
        visible: true,
        styles: {},
        children: [{ id: "k", visible: true, styles: {} }],
      });
    }
    const bare = PageConfigV2Schema.parse(
      page([{ id: "c", type: "collection" }]),
    );
    expect(bare.elements[0]).toMatchObject({
      props: { layout: "list" },
      children: [],
    });
  });

  it("rejects nested collections, header elements, legacy children and bad props", () => {
    const bad = (children: unknown[], props: object = { layout: "list" }) =>
      PageConfigV2Schema.safeParse(
        page([{ id: "c", type: "collection", props, children }]),
      ).success;
    expect(bad([{ id: "n", type: "collection" }])).toBe(false);
    expect(bad([{ id: "n", type: "profile" }])).toBe(false);
    expect(bad([{ id: "n", type: "social-links" }])).toBe(false);
    expect(
      bad([{ id: "n", type: "legacy", props: { block: {} }, visible: false }]),
    ).toBe(false);
    expect(bad([], { layout: "masonry" })).toBe(false);
    expect(bad([], { layout: "list", title: "x".repeat(301) })).toBe(false);
    expect(bad([], { layout: "list", collapsed: true })).toBe(false);
    expect(
      bad([{ id: "n", type: "button", props: { url: "javascript:alert(1)" } }]),
    ).toBe(false);
  });

  it("leaves v2 configs without collections unchanged, and v1 never converts to one", () => {
    const plain = page([{ id: "a", type: "divider" }]);
    expect(toV2(plain).elements).toEqual([
      { id: "a", type: "divider", props: {}, styles: {}, visible: true },
    ]);
    const v1 = toV2({
      schemaVersion: 1,
      template: "classic",
      profile: { title: "T", socials: [] },
      blocks: [{ id: "b", type: "link", text: "x", url: "https://a.vn" }],
      layout: { main: { blocks: ["b"] } },
    });
    expect(v1.elements.some((e) => e.type === "collection")).toBe(false);
  });
});

describe("element ids", () => {
  it("rejects control characters (reserved for drop-zone ids)", () => {
    const zoneLike = "\u0000zone:c1";
    expect(PageConfigV2Schema.safeParse(page([el(zoneLike)])).success).toBe(
      false,
    );
    expect(
      PageConfigV2Schema.safeParse(page([col("c1", [el("a\nb")])])).success,
    ).toBe(false);
  });

  it("still converts a v1 block whose id has a control character", () => {
    const v2 = toV2({
      schemaVersion: 1,
      template: "classic",
      profile: { title: "A" },
      layout: { main: { blocks: ["x\u0000y"] } },
      blocks: [
        { id: "x\u0000y", type: "link", text: "Hi", url: "https://a.vn" },
      ],
    });
    const button = v2.elements.find((e) => e.type === "button");
    expect(button?.id).toMatch(/^el-block/);
  });
});
