/**
 * V2-57: pure edits of a v2 page's ordered `elements[]`. Each returns a new array; array order is render order (D3).
 */
import {
  CHILD_TYPES,
  flatElements,
  MAX_ELEMENTS,
  PageConfigV2Schema,
  type ChildElement,
  type Element,
  type ElementType,
} from "@/lib/schemas/page-v2";
import { ELEMENTS } from "./registry";

/** Types a page may hold once (the schema's single-type rule). */
export const SINGLE: readonly ElementType[] = [
  "profile",
  "social-links",
  "catalog",
];

/** How many leading elements are profile/social-links: the editor shows those as its fixed profile header. */
export function headerLength(list: Element[]) {
  let n = 0;
  while (n < list.length && ["profile", "social-links"].includes(list[n].type))
    n++;
  return n;
}

/** `el-` + 12 random hex characters, never one of `taken`. */
export function newElementId(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const id =
      "el-" +
      Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    if (!used.has(id)) return id;
  }
}

/** Elements on the page, collection children included (what MAX_ELEMENTS counts). */
export const countElements = (list: Element[]) => flatElements(list).length;

type Collection = Extract<Element, { type: "collection" }>;
/** Where an element sits: `parent` is its collection's id, or null at the top level. */
export type Place = { parent: string | null; index: number };

/** The place of `id`, or null when the page has no such element. */
export function locate(list: Element[], id: string): Place | null {
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (el.id === id) return { parent: null, index: i };
    if (el.type === "collection") {
      const j = el.children.findIndex((c) => c.id === id);
      if (j >= 0) return { parent: el.id, index: j };
    }
  }
  return null;
}

/** Whether `el` may sit inside a collection (one level: no collections, profile, social links or legacy). */
export const canNest = (el: Element): el is ChildElement =>
  (CHILD_TYPES as string[]).includes(el.type);

/** The elements of container `parent` (null = top level), or undefined when it isn't a collection on the page. */
function itemsOf(list: Element[], parent: string | null) {
  if (parent === null) return list;
  const c = list.find((el) => el.id === parent);
  return c?.type === "collection" ? c.children : undefined;
}

/** `list` with container `parent`'s items replaced by `fn(items)`. */
function withItems(
  list: Element[],
  parent: string | null,
  fn: (items: Element[]) => Element[],
): Element[] {
  if (parent === null) return fn(list);
  return list.map((el) =>
    el.id === parent && el.type === "collection"
      ? { ...el, children: fn(el.children) as ChildElement[] }
      : el,
  );
}

const insertAt = <T>(items: T[], index: number, item: T) => {
  const at = Math.max(0, Math.min(index, items.length));
  return [...items.slice(0, at), item, ...items.slice(at)];
};

/** Whether the library may add `type` (single types only once, and the 100-element cap), into `parent` if given. */
export function canAdd(list: Element[], type: ElementType, parent?: string) {
  const all = flatElements(list);
  return (
    all.length < MAX_ELEMENTS &&
    !(SINGLE.includes(type) && all.some((el) => el.type === type)) &&
    (parent === undefined ||
      ((CHILD_TYPES as string[]).includes(type) && !!itemsOf(list, parent)))
  );
}

/**
 * Inserts a new element of `type` at `index` (default: the end) of the top level, or of collection `parent`.
 * Returns the list unchanged when not allowed.
 */
export function addElement(
  list: Element[],
  type: ElementType,
  index?: number,
  parent?: string,
): { list: Element[]; id?: string } {
  if (!canAdd(list, type, parent)) return { list };
  const id = newElementId(flatElements(list).map((el) => el.id));
  const el = {
    id,
    type,
    props: ELEMENTS[type].create(),
    styles: {},
    visible: true,
  } as Element;
  return {
    list: withItems(list, parent ?? null, (items) =>
      insertAt(items, index ?? items.length, el),
    ),
    id,
  };
}

/** Inserts an empty collection (List layout) at `index` of the top level. */
export function addCollection(
  list: Element[],
  index = 0,
): { list: Element[]; id?: string } {
  if (countElements(list) >= MAX_ELEMENTS) return { list };
  const id = newElementId(flatElements(list).map((el) => el.id));
  const el: Collection = {
    id,
    type: "collection",
    props: { title: "", layout: "list" },
    styles: {},
    visible: true,
    children: [],
  };
  return { list: insertAt(list, index, el as Element), id };
}

/** Removes `id` wherever it is; a collection goes with its children. */
export const removeElement = (list: Element[], id: string): Element[] =>
  list
    .filter((el) => el.id !== id)
    .map((el) =>
      el.type === "collection" && el.children.some((c) => c.id === id)
        ? { ...el, children: el.children.filter((c) => c.id !== id) }
        : el,
    );

/**
 * Puts `el` back at `place` (undo of a delete). Unchanged when its id is taken again, the container is gone, or the
 * page would break the cap or the one-level rule. A missing collection puts a child back at the top level.
 */
export function insertElement(
  list: Element[],
  el: Element,
  place: Place,
): Element[] {
  const all = flatElements(list);
  const incoming = flatElements([el]);
  if (
    incoming.some((e) => all.some((x) => x.id === e.id)) ||
    all.length + incoming.length > MAX_ELEMENTS
  )
    return list;
  const parent =
    place.parent !== null && itemsOf(list, place.parent) && canNest(el)
      ? place.parent
      : null;
  const index = parent === place.parent ? place.index : list.length;
  return withItems(list, parent, (items) => insertAt(items, index, el));
}

/** Moves the element at `from` to `to` (dnd-kit's arrayMove semantics). Out-of-range moves change nothing. */
export function reorderElements<T>(list: T[], from: number, to: number) {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length
  )
    return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** One step up (-1) or down (1) inside its own container: the button and keyboard fallback. */
export function moveElement(list: Element[], id: string, dir: -1 | 1) {
  const place = locate(list, id);
  if (!place) return list;
  return withItems(list, place.parent, (items) =>
    reorderElements(items, place.index, place.index + dir),
  );
}

/**
 * Moves `id` to `index` of container `parent` (null = top level), as dnd-kit's arrayMove inside one container and
 * an insert before `index` across containers. Unchanged when the move would nest a collection, the profile, the
 * social links or a legacy element, or `parent` is not a collection on the page.
 */
export function moveTo(
  list: Element[],
  id: string,
  parent: string | null,
  index: number,
): Element[] {
  const from = locate(list, id);
  const target = itemsOf(list, parent);
  if (!from || !target) return list;
  if (from.parent === parent)
    return withItems(list, parent, (items) =>
      reorderElements(items, from.index, Math.min(index, items.length - 1)),
    );
  const el = itemsOf(list, from.parent)![from.index];
  if (parent !== null && !canNest(el)) return list;
  return withItems(removeElement(list, id), parent, (items) =>
    insertAt(items, index, el),
  );
}

/** Shows or hides an element anywhere on the page. Legacy elements always stay hidden. */
export const toggleVisible = (list: Element[], id: string): Element[] =>
  list.map((el) =>
    el.id === id && el.type !== "legacy"
      ? ({ ...el, visible: !el.visible } as Element)
      : el.type === "collection" && el.children.some((c) => c.id === id)
        ? {
            ...el,
            children: el.children.map((c) =>
              c.id === id ? { ...c, visible: !c.visible } : c,
            ),
          }
        : el,
  );

/** A Vietnamese message when a page breaks the v2 save caps (a converted v1 page may), else null. */
export function limitProblem(config: {
  elements?: unknown;
  catalog?: { products?: unknown };
}): string | null {
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  // Collection children count too (a raw config, so their shape is not trusted here).
  const elements = Array.isArray(config.elements)
    ? config.elements.reduce<number>(
        (n, el) => n + 1 + count((el as { children?: unknown })?.children),
        0,
      )
    : 0;
  const products = count(config.catalog?.products);
  if (elements > MAX_ELEMENTS)
    return `Trang có ${elements} phần tử, tối đa ${MAX_ELEMENTS}. Xóa bớt ${elements - MAX_ELEMENTS} phần tử rồi lưu lại.`;
  if (products > 500)
    return `Trang có ${products} sản phẩm, tối đa 500. Xóa bớt ${products - 500} sản phẩm rồi lưu lại.`;
  return null;
}

/** Why a v2 config can't be saved (Vietnamese), or null when PageConfigV2Schema accepts it. */
export function draftProblem(config: unknown): string | null {
  const capped =
    config && typeof config === "object"
      ? limitProblem(config as Parameters<typeof limitProblem>[0])
      : null;
  if (capped) return capped;
  const parsed = PageConfigV2Schema.safeParse(config);
  return parsed.success
    ? null
    : "Dữ liệu trang không hợp lệ: " + parsed.error.issues[0].message;
}
