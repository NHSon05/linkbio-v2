/**
 * V2-57: pure edits of a v2 page's ordered `elements[]`. Each returns a new array; array order is render order (D3).
 */
import {
  MAX_ELEMENTS,
  PageConfigV2Schema,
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

/** Whether the library may add `type` (single types only once, and the 100-element cap). */
export function canAdd(list: Element[], type: ElementType) {
  return (
    list.length < MAX_ELEMENTS &&
    !(SINGLE.includes(type) && list.some((el) => el.type === type))
  );
}

/** Inserts a new element of `type` at `index` (default: the end). Returns the list unchanged when not allowed. */
export function addElement(
  list: Element[],
  type: ElementType,
  index = list.length,
): { list: Element[]; id?: string } {
  if (!canAdd(list, type)) return { list };
  const id = newElementId(list.map((el) => el.id));
  const el = {
    id,
    type,
    props: ELEMENTS[type].create(),
    styles: {},
    visible: true,
  } as Element;
  const at = Math.max(0, Math.min(index, list.length));
  return { list: [...list.slice(0, at), el, ...list.slice(at)], id };
}

export const removeElement = (list: Element[], id: string) =>
  list.filter((el) => el.id !== id);

/** Moves the element at `from` to `to` (dnd-kit's arrayMove semantics). Out-of-range moves change nothing. */
export function reorderElements(list: Element[], from: number, to: number) {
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

/** One step up (-1) or down (1): the button and keyboard fallback. */
export function moveElement(list: Element[], id: string, dir: -1 | 1) {
  const i = list.findIndex((el) => el.id === id);
  return i < 0 ? list : reorderElements(list, i, i + dir);
}

/** Shows or hides an element. Legacy elements always stay hidden. */
export const toggleVisible = (list: Element[], id: string) =>
  list.map((el) =>
    el.id === id && el.type !== "legacy"
      ? ({ ...el, visible: !el.visible } as Element)
      : el,
  );

/** A Vietnamese message when a page breaks the v2 save caps (a converted v1 page may), else null. */
export function limitProblem(config: {
  elements?: unknown;
  catalog?: { products?: unknown };
}): string | null {
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const elements = count(config.elements);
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
