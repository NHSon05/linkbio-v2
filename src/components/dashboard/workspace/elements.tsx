"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type Over,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  EllipsisVertical,
  Eye,
  EyeOff,
  Folder,
  FolderInput,
  FolderOutput,
  GalleryHorizontal,
  GripVertical,
  LayoutGrid,
  Maximize,
  Plus,
  Rows2,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ELEMENTS, type ElementField } from "@/lib/elements/registry";
import {
  addCollection,
  addElement,
  canAdd,
  canNest,
  countElements,
  headerLength,
  insertElement,
  limitProblem,
  locate,
  moveElement,
  moveTo,
  removeElement,
  toggleVisible,
} from "@/lib/elements/list";
import {
  CHILD_TYPES,
  COLLECTION_LAYOUTS,
  ELEMENT_TYPES,
  flatElements,
  LAYOUTS,
  MAX_ELEMENTS,
  UrlSchema,
  type Element,
  type ElementType,
} from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { cn } from "@/lib/utils";
import { ImageField } from "./image-field";
import { InlineEdit } from "./inline-edit";
import type { UpdateDraft } from "./products";

/** Types drawn on their own; the renderer ignores their `layout`. */
const STANDALONE = new Set<string>(["profile", "social-links", "catalog"]);
const LAYOUT_LABELS: Record<(typeof LAYOUTS)[number], string> = {
  stack: "Xếp chồng",
  list: "Danh sách",
  grid: "Lưới 2 cột",
  slide: "Trượt ngang",
};
const COLLECTION_LAYOUT_OPTIONS: Record<
  (typeof COLLECTION_LAYOUTS)[number],
  { label: string; icon: typeof Rows2 }
> = {
  list: { label: "Danh sách", icon: Rows2 },
  grid: { label: "Lưới", icon: LayoutGrid },
  carousel: { label: "Băng chuyền", icon: GalleryHorizontal },
  showcase: { label: "Nổi bật", icon: Maximize },
};
const OPTION =
  "h-auto flex-1 flex-col gap-1.5 rounded-lg! border bg-muted/40 px-2 py-2.5 text-xs font-medium hover:bg-muted data-[state=on]:bg-card data-[state=on]:ring-2 data-[state=on]:ring-primary";
const URL_ERROR = "Chỉ dùng liên kết http(s) hoặc đường dẫn bắt đầu bằng /.";
const urlProblem = (value: string) =>
  UrlSchema.safeParse(value).success ? null : URL_ERROR;

type Collection = Extract<Element, { type: "collection" }>;
type Editable = Exclude<Element, { type: "legacy" } | Collection>;

/** The field a card edits in place as its title: the registry's first text field. */
const titleField = (type: ElementType) =>
  ELEMENTS[type].fields.find((f) => f.kind === "text" || f.kind === "textarea");
/** The field a card edits in place under its title: the registry's first URL field. */
const urlField = (type: ElementType) =>
  ELEMENTS[type].fields.find((f) => f.kind === "url");

/** Short name for lists and screen readers. */
export function elementLabel(el: Element): string {
  if (el.type === "legacy") return "Khối cũ";
  if (el.type === "collection") return collectionName(el);
  const p = el.props as Record<string, unknown>;
  const text = [p.text, p.title, p.alt].find(
    (v): v is string => typeof v === "string" && v.trim() !== "",
  );
  return text ?? ELEMENTS[el.type].label;
}
const collectionName = (c: Collection) =>
  `bộ sưu tập “${c.props.title?.trim() || "chưa đặt tên"}”`;

const typeLabel = (el: Element) =>
  el.type === "legacy"
    ? "Khối cũ"
    : el.type === "collection"
      ? "Bộ sưu tập"
      : ELEMENTS[el.type].label;

/** Edits element `id` wherever it is (collection children included) in the draft. */
const editElement = <T extends Element = Editable>(
  update: UpdateDraft,
  id: string,
  fn: (target: T) => void,
  collection = false,
) =>
  update((d) => {
    const target = flatElements(d.elements).find((e) => e.id === id);
    if (
      target &&
      target.type !== "legacy" &&
      (target.type === "collection") === collection
    )
      fn(target as T);
  });
const setProp = (
  update: UpdateDraft,
  id: string,
  key: string,
  value: unknown,
) =>
  editElement(update, id, (t) => {
    (t.props as Record<string, unknown>)[key] = value;
  });

/** Droppable id of a collection's dashed drop zone. Element ids never start with a NUL character in practice. */
const zoneId = (collection: string) => "\u0000zone:" + collection;

/**
 * V2-57/58, Linktree-style "Liên kết" tab: the page's element cards after the leading profile/social-links header.
 * "Thêm bộ sưu tập" and "+ Thêm" insert at the top. Each card edits its title and link in place, shows/hides with a
 * switch, deletes with an undo toast, and reorders by drag handle (pointer, touch, keyboard) or the up/down
 * buttons. Collections (one level) hold their own cards: drag cards in and out, or use "Chuyển vào bộ sưu tập…" /
 * "Đưa ra ngoài". Other registry fields sit under "Thêm tùy chọn".
 */
export function ElementList({
  draft,
  update,
  locked,
  selected,
  onSelect,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const list = draft.elements;
  const head = headerLength(list);
  const cards = list.slice(head);
  const collections = cards.filter(
    (el): el is Collection => el.type === "collection",
  );
  // The card whose "Thêm tùy chọn" is open, the card just added (its title opens for editing), collapsed collections.
  const [expanded, setExpanded] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const addButton = useRef<HTMLButtonElement>(null);
  // True from pickup until the item first leaves its own slot (see onDragOver below).
  const justLifted = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const find = (id: UniqueIdentifier) =>
    flatElements(list).find((e) => e.id === id);
  const zoneOf = (item: Active | Over) =>
    item.data.current?.zone as string | undefined;
  const nameOf = (item: Active | Over) => {
    const el = find(item.id);
    return el ? elementLabel(el) : "phần tử";
  };
  const position = (item: Active | Over) => {
    const zone = zoneOf(item);
    const parent = zone ?? locate(list, String(item.id))?.parent ?? null;
    const c = collections.find((e) => e.id === parent);
    if (zone) return `cuối ${c ? collectionName(c) : "bộ sưu tập"}`;
    if (c) {
      const i = c.children.findIndex((e) => e.id === item.id);
      return `vị trí ${i + 1} trên ${c.children.length} trong ${collectionName(c)}`;
    }
    const i = cards.findIndex((e) => e.id === item.id);
    return `vị trí ${i + 1} trên ${cards.length}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      justLifted.current = true;
      return `Đã nhấc ${nameOf(active)}, ${position(active)}.`;
    },
    onDragOver: ({ active, over }) => {
      // Right after pickup dnd-kit reports the item over its own slot; announcing that would replace
      // the pickup message before a screen reader reads it. undefined = no announcement.
      const stay = justLifted.current && over?.id === active.id;
      justLifted.current = false;
      if (stay) return undefined;
      return over
        ? `${nameOf(active)} đang ở ${position(over)}.`
        : `${nameOf(active)} không ở trên danh sách.`;
    },
    onDragEnd: ({ active, over }) =>
      over
        ? `Đã thả ${nameOf(active)} vào ${position(over)}.`
        : `Đã thả ${nameOf(active)} ngoài danh sách, không có thay đổi.`,
    onDragCancel: ({ active }) =>
      `Đã hủy kéo. ${nameOf(active)} giữ nguyên vị trí.`,
  };

  /**
   * Only targets the dragged card may land on: a collection, the profile or social links only reach top-level cards.
   * Under the pointer, a card or drop zone inside a collection wins over the collection around it.
   */
  const collision: CollisionDetection = (args) => {
    const active = find(args.active.id);
    const nestable = !!active && canNest(active);
    const inside = (id: UniqueIdentifier, zone: unknown) =>
      !!zone || (locate(list, String(id))?.parent ?? null) !== null;
    const droppableContainers = args.droppableContainers.filter(
      (c) => nestable || !inside(c.id, c.data.current?.zone),
    );
    const hits = pointerWithin({ ...args, droppableContainers });
    if (hits.length) {
      const zone = (id: UniqueIdentifier) =>
        droppableContainers.find((c) => c.id === id)?.data.current?.zone;
      const deep = hits.filter((h) => inside(h.id, zone(h.id)));
      return deep.length ? deep : hits;
    }
    return closestCenter({ ...args, droppableContainers });
  };

  const change = (fn: (list: Element[]) => Element[]) =>
    update((d) => {
      d.elements = fn(d.elements);
    });
  /** Inserts `type` at the top of the cards (below the header), or of collection `parent`; returns its id. */
  function add(type: ElementType, parent?: string) {
    const { list: next, id } = addElement(
      list,
      type,
      parent ? 0 : head,
      parent,
    );
    if (!id) return undefined;
    update((d) => {
      d.elements = next;
    });
    if (parent) setCollapsed((prev) => without(prev, parent));
    setFresh(id);
    onSelect(id);
    return id;
  }
  function addNewCollection() {
    const { list: next, id } = addCollection(list, head);
    if (!id) return;
    update((d) => {
      d.elements = next;
    });
    setFresh(id);
    onSelect(id);
    setTimeout(() => focusCard(id));
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const id = String(active.id);
    const zone = zoneOf(over);
    if (zone) {
      const c = collections.find((e) => e.id === zone);
      if (c) change((l) => moveTo(l, id, zone, c.children.length));
      return;
    }
    const to = locate(list, String(over.id));
    const el = find(id);
    if (!to || !el) return;
    // A collection can't nest: dropped on a card inside one, it lands where that collection is.
    if (to.parent !== null && !canNest(el)) {
      const outer = locate(list, to.parent)!;
      change((l) => moveTo(l, id, null, outer.index));
      return;
    }
    change((l) => moveTo(l, id, to.parent, to.index));
  }
  function remove(el: Element) {
    const place = locate(list, el.id);
    change((l) => removeElement(l, el.id));
    if (selected === el.id) onSelect(null);
    addButton.current?.focus();
    toast(`Đã xóa ${elementLabel(el)}.`, {
      action: {
        label: "Hoàn tác",
        onClick: () =>
          place &&
          update((d) => {
            d.elements = insertElement(d.elements, el, place);
          }),
      },
    });
  }
  /** Moves `el` out of its collection, right after it. */
  function takeOut(el: Element, parent: string) {
    const at = locate(list, parent)!.index + 1;
    change((l) => moveTo(l, el.id, null, at));
  }

  const card = (
    el: Element,
    i: number,
    siblings: Element[],
    parent?: Collection,
  ) => {
    const common = {
      locked,
      selected: selected === el.id,
      fresh: fresh === el.id,
      first: i === 0,
      last: i === siblings.length - 1,
      onSelect: () => selected !== el.id && onSelect(el.id),
      onMove: (dir: -1 | 1) => change((l) => moveElement(l, el.id, dir)),
      onVisible: () => change((l) => toggleVisible(l, el.id)),
      onRemove: () => remove(el),
      update,
    };
    if (el.type === "collection")
      return (
        <CollectionCard
          key={el.id}
          el={el}
          {...common}
          collapsed={collapsed.has(el.id)}
          onCollapse={() =>
            setCollapsed((prev) =>
              prev.has(el.id) ? without(prev, el.id) : new Set(prev).add(el.id),
            )
          }
          picker={(trigger) => (
            <AddPicker
              list={list}
              parent={el}
              disabled={locked}
              onPick={(type) => add(type, el.id)}
              trigger={trigger}
            />
          )}
        >
          {el.children.map((child, j) => card(child, j, el.children, el))}
        </CollectionCard>
      );
    return (
      <ElementCard
        key={el.id}
        el={el}
        {...common}
        parent={parent}
        expanded={expanded === el.id}
        onExpand={() => setExpanded(expanded === el.id ? null : el.id)}
        targets={parent || !canNest(el) ? [] : collections}
        onMoveInto={(c) => {
          change((l) => moveTo(l, el.id, c.id, c.children.length));
          setCollapsed((prev) => without(prev, c.id));
        }}
        onTakeOut={parent ? () => takeOut(el, parent.id) : undefined}
      />
    );
  };

  const cap = limitProblem(draft);
  return (
    <div className="grid min-w-0 gap-4">
      {cap && (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
        >
          {cap}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          size="lg"
          className="w-full rounded-full text-base"
          disabled={locked || countElements(list) >= MAX_ELEMENTS}
          onClick={addNewCollection}
        >
          <LayoutGrid />
          Thêm bộ sưu tập
        </Button>
        <AddPicker
          list={list}
          disabled={locked}
          buttonRef={addButton}
          onPick={(type) => add(type)}
        />
      </div>
      <DndContext
        id="element-list"
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Nhấn Space hoặc Enter để nhấc phần tử. Dùng phím mũi tên lên, xuống để di chuyển, cả vào hoặc ra khỏi bộ sưu tập; nhấn Space hoặc Enter để thả, Esc để hủy.",
          },
        }}
        onDragStart={({ active }) => {
          // dnd-kit's keyboard moves and collisions assume rows of similar height: an expanded card could not
          // leave its slot with the arrow keys. Collapse it while it is dragged.
          if (active.id === expanded) setExpanded(null);
          if (find(active.id)?.type === "collection")
            setCollapsed((prev) => new Set(prev).add(String(active.id)));
        }}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={cards.map((e) => e.id)}
          strategy={verticalListSortingStrategy}
        >
          <ol aria-label="Các phần tử của trang" className="grid gap-3">
            {cards.map((el, i) => card(el, i, cards))}
          </ol>
        </SortableContext>
      </DndContext>
      {!cards.length && <EmptyState />}
    </div>
  );
}

const without = (set: ReadonlySet<string>, id: string) => {
  const next = new Set(set);
  next.delete(id);
  return next;
};

/** The Links tab with no cards yet. */
function EmptyState() {
  return (
    <div className="grid justify-items-center gap-1 px-4 py-10 text-center">
      <svg
        aria-hidden
        viewBox="0 0 120 64"
        className="mb-3 h-16 w-28 text-muted-foreground"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
      >
        {[0, 1, 2].map((i) => (
          <g
            key={i}
            transform={`translate(${24 - i * 12} ${i * 12}) rotate(4 48 12)`}
          >
            <rect
              x="0"
              y="0"
              width="84"
              height="24"
              rx="5"
              className="fill-card"
            />
            <rect
              x="5"
              y="5"
              width="14"
              height="14"
              rx="3"
              className="fill-muted"
            />
            <path d="m74 9 3 3-3 3" />
          </g>
        ))}
      </svg>
      <p className="font-semibold">Chưa có liên kết nào</p>
      <p className="max-w-64 text-sm text-muted-foreground">
        Cho mọi người biết bạn là ai. Thêm liên kết để bắt đầu.
      </p>
    </div>
  );
}

/**
 * A collection: in-place title, "+" (add into it), collapse, a ⋮ menu (show/hide, move up/down, delete), the layout
 * option cards, its own sortable cards, a dashed drop zone and "+ Thêm".
 */
function CollectionCard({
  el,
  locked,
  selected,
  fresh,
  first,
  last,
  collapsed,
  onSelect,
  onCollapse,
  onMove,
  onVisible,
  onRemove,
  update,
  picker,
  children,
}: CardProps & {
  el: Collection;
  collapsed: boolean;
  onCollapse: () => void;
  /** An AddPicker into this collection, opened by `trigger`. */
  picker: (trigger: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    listeners,
    attributes,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: el.id, disabled: locked });
  const { setNodeRef: setZoneRef, isOver } = useDroppable({
    id: zoneId(el.id),
    data: { zone: el.id },
    disabled: locked,
  });
  const name = collectionName(el);
  const bodyId = `el-${el.id}-body`;
  const edit = (fn: (c: Collection) => void) =>
    editElement<Collection>(update, el.id, fn, true);
  return (
    <li
      ref={setNodeRef}
      data-element-id={el.id}
      data-collection=""
      onFocus={onSelect}
      onClick={onSelect}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "grid gap-3 rounded-lg border bg-card p-2 pb-3 text-sm shadow-soft",
        selected && "ring-2 ring-primary",
        isDragging && "relative z-10 shadow-float",
      )}
    >
      <div className="flex items-center gap-1.5 pr-1">
        <Button
          ref={setActivatorNodeRef}
          variant="ghost"
          size="icon-sm"
          className="cursor-grab touch-none text-muted-foreground"
          {...attributes}
          {...listeners}
          aria-label={`Kéo để sắp xếp ${name}`}
        >
          <GripVertical />
        </Button>
        <Folder
          aria-hidden
          className="size-5 shrink-0 fill-muted text-muted-foreground"
        />
        <div
          className={cn(
            "grid min-w-0 flex-1 gap-0.5",
            !el.visible && "opacity-60",
          )}
        >
          <span className="text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
            Bộ sưu tập · {el.children.length} phần tử
            {!el.visible && " · đang ẩn"}
          </span>
          <InlineEdit
            id={`el-${el.id}-title`}
            label="Tiêu đề bộ sưu tập"
            value={el.props.title ?? ""}
            placeholder="Thêm tiêu đề bộ sưu tập"
            startEditing={fresh}
            className="font-semibold"
            onCommit={(value) =>
              edit((c) => {
                c.props.title = value;
              })
            }
          />
        </div>
        {picker(
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Thêm phần tử vào ${name}`}
            disabled={locked}
          >
            <Plus />
          </Button>,
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          aria-label={`${collapsed ? "Mở rộng" : "Thu gọn"} ${name}`}
          onClick={onCollapse}
        >
          <ChevronUp className={collapsed ? "rotate-180" : undefined} />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Tùy chọn ${name}`}
              disabled={locked}
            >
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onVisible}>
              {el.visible ? <EyeOff /> : <Eye />}
              {el.visible ? "Ẩn bộ sưu tập" : "Hiện bộ sưu tập"}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={first} onSelect={() => onMove(-1)}>
              <ArrowUp />
              Đưa lên
            </DropdownMenuItem>
            <DropdownMenuItem disabled={last} onSelect={() => onMove(1)}>
              <ArrowDown />
              Đưa xuống
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              Xóa bộ sưu tập
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {!collapsed && (
        <div id={bodyId} className="grid gap-3 px-1">
          <ToggleGroup
            type="single"
            aria-label={`Bố cục ${name}`}
            className="grid w-full grid-cols-4"
            value={el.props.layout}
            disabled={locked}
            onValueChange={(value) =>
              value &&
              edit((c) => {
                c.props.layout = value as Collection["props"]["layout"];
              })
            }
          >
            {COLLECTION_LAYOUTS.map((l) => {
              const { label, icon: Icon } = COLLECTION_LAYOUT_OPTIONS[l];
              return (
                <ToggleGroupItem key={l} value={l} className={OPTION}>
                  <Icon aria-hidden />
                  {label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
          <SortableContext
            items={el.children.map((c) => c.id)}
            strategy={verticalListSortingStrategy}
          >
            <ol aria-label={`Các phần tử trong ${name}`} className="grid gap-3">
              {children}
            </ol>
          </SortableContext>
          <div
            ref={setZoneRef}
            className={cn(
              "rounded-lg border-thick border-dashed px-3 text-center text-xs text-muted-foreground",
              el.children.length ? "py-2" : "py-6",
              isOver && "border-primary bg-primary/5 text-foreground",
            )}
          >
            Thêm hoặc kéo liên kết vào bộ sưu tập này
          </div>
          {picker(
            <Button
              variant="secondary"
              className="w-full rounded-full"
              aria-label={`Thêm vào ${name}`}
              disabled={locked}
            >
              <Plus />
              Thêm
            </Button>,
          )}
        </div>
      )}
    </li>
  );
}

/** Focuses a just-added card's title input (its starter text selected, so typing replaces it), or its drag handle. */
function focusCard(id: string) {
  const card = document.querySelector(`[data-element-id="${CSS.escape(id)}"]`);
  const input = card?.querySelector<HTMLInputElement>("input, textarea");
  if (input) {
    input.focus();
    input.select();
  } else card?.querySelector<HTMLElement>("button")?.focus();
}

/**
 * The "+ Thêm" button and its element picker (the registry types, searchable). With `parent`, it adds into that
 * collection and offers only the types a collection may hold; `trigger` replaces the default button.
 */
function AddPicker({
  list,
  parent,
  disabled,
  buttonRef,
  onPick,
  trigger,
}: {
  list: Element[];
  parent?: Collection;
  disabled: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onPick: (type: ElementType) => string | undefined;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The element just added: focus goes into it, not back to "+ Thêm", when the dialog closes.
  const picked = useRef<string | undefined>(undefined);
  const q = query.trim().toLocaleLowerCase("vi");
  const types = ELEMENT_TYPES.filter(
    (t) =>
      (!parent || (CHILD_TYPES as string[]).includes(t)) &&
      `${ELEMENTS[t].label} ${ELEMENTS[t].summary}`
        .toLocaleLowerCase("vi")
        .includes(q),
  );
  const full = countElements(list) >= MAX_ELEMENTS;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <DialogTrigger asChild disabled={disabled}>
        {trigger ?? (
          <Button
            ref={buttonRef}
            size="lg"
            className="w-full rounded-full text-base"
            disabled={disabled}
          >
            <Plus />
            Thêm
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-lg"
        onCloseAutoFocus={(e) => {
          const id = picked.current;
          picked.current = undefined;
          if (!id) return;
          e.preventDefault();
          focusCard(id);
        }}
      >
        <DialogHeader>
          <DialogTitle>Thêm phần tử</DialogTitle>
          <DialogDescription>
            {parent
              ? `Phần tử mới được thêm lên đầu ${collectionName(parent)}.`
              : "Phần tử mới được thêm lên đầu danh sách."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Tìm loại phần tử"
            placeholder="Tìm loại phần tử"
            className="pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <ul className="-mx-1 grid max-h-[60vh] gap-1 overflow-y-auto px-1 sm:grid-cols-2">
          {types.map((type) => {
            const reason = canAdd(list, type, parent?.id)
              ? null
              : full
                ? `Trang đã có tối đa ${MAX_ELEMENTS} phần tử.`
                : "Trang đã có phần tử này.";
            return (
              <li key={type}>
                {/* aria-disabled, not disabled: keyboard and screen-reader users can still reach the reason. */}
                <button
                  type="button"
                  aria-label={ELEMENTS[type].label}
                  aria-describedby={`pick-${type}`}
                  aria-disabled={reason ? true : undefined}
                  onClick={() => {
                    if (reason) return;
                    picked.current = onPick(type);
                    setOpen(false);
                  }}
                  className="grid w-full gap-0.5 rounded-lg p-2.5 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
                >
                  <span className="font-medium">{ELEMENTS[type].label}</span>
                  <span
                    id={`pick-${type}`}
                    className="text-xs text-muted-foreground"
                  >
                    {reason ?? ELEMENTS[type].summary}
                  </span>
                </button>
              </li>
            );
          })}
          {!types.length && (
            <li className="p-2.5 text-sm text-muted-foreground">
              Không có loại phần tử nào khớp.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

type CardProps = {
  locked: boolean;
  selected: boolean;
  fresh: boolean;
  first: boolean;
  last: boolean;
  onSelect: () => void;
  onMove: (dir: -1 | 1) => void;
  onVisible: () => void;
  onRemove: () => void;
  update: UpdateDraft;
};

function ElementCard({
  el,
  locked,
  selected,
  expanded,
  fresh,
  first,
  last,
  parent,
  targets,
  onSelect,
  onExpand,
  onMove,
  onVisible,
  onRemove,
  onMoveInto,
  onTakeOut,
  update,
}: CardProps & {
  el: Exclude<Element, Collection>;
  expanded: boolean;
  /** The collection this card is in. */
  parent?: Collection;
  /** Collections the card can move into ("Chuyển vào bộ sưu tập…"). */
  targets: Collection[];
  onExpand: () => void;
  onMoveInto: (c: Collection) => void;
  /** "Đưa ra ngoài": out of its collection. */
  onTakeOut?: () => void;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    listeners,
    attributes,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: el.id, disabled: locked });
  const label = elementLabel(el);
  const legacy = el.type === "legacy";
  const title = legacy ? undefined : titleField(el.type);
  const url = legacy ? undefined : urlField(el.type);
  const props = el.props as Record<string, unknown>;
  const text = (key: string) =>
    typeof props[key] === "string" ? (props[key] as string) : "";
  return (
    <li
      ref={setNodeRef}
      data-element-id={el.id}
      onFocus={onSelect}
      onClick={onSelect}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "rounded-lg bg-card text-sm shadow-soft",
        selected && "ring-2 ring-primary",
        isDragging && "relative z-10 shadow-float",
      )}
    >
      <div className="flex items-start gap-1.5 p-2 pr-3">
        <Button
          ref={setActivatorNodeRef}
          variant="ghost"
          size="icon-sm"
          className="mt-0.5 cursor-grab touch-none text-muted-foreground"
          {...attributes}
          {...listeners}
          aria-label={`Kéo để sắp xếp ${label}`}
        >
          <GripVertical />
        </Button>
        <div
          className={cn(
            "grid min-w-0 flex-1 gap-1 pt-1",
            !el.visible && !legacy && "opacity-60",
          )}
        >
          <span className="text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
            {typeLabel(el)}
            {!el.visible && !legacy && " · đang ẩn"}
          </span>
          {title ? (
            <InlineEdit
              id={`el-${el.id}-${title.key}`}
              label={title.label}
              value={text(title.key)}
              placeholder={`Thêm ${title.label.toLocaleLowerCase("vi")}`}
              multiline={title.kind === "textarea"}
              startEditing={fresh}
              className="font-semibold"
              onCommit={(value) => setProp(update, el.id, title.key, value)}
            />
          ) : (
            <span className="truncate font-semibold">{label}</span>
          )}
          {url && (
            <InlineEdit
              id={`el-${el.id}-${url.key}`}
              label={url.label}
              value={text(url.key)}
              placeholder="Thêm liên kết"
              validate={urlProblem}
              className="text-xs text-muted-foreground"
              onCommit={(value) => setProp(update, el.id, url.key, value)}
            />
          )}
          {legacy && (
            <p className="text-xs text-muted-foreground">
              Khối này thuộc mẫu cũ và không còn được hỗ trợ, nên không hiện
              trên trang. Nội dung được giữ lại để không mất dữ liệu; bạn có thể
              xóa nếu không cần.
            </p>
          )}
        </div>
        {!legacy && (
          <Switch
            className="mt-1.5"
            checked={el.visible}
            onCheckedChange={onVisible}
            aria-label={`Hiện/Ẩn ${label}`}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-0.5 px-2 pb-2 sm:pl-10">
        {!legacy && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            aria-expanded={expanded}
            aria-controls={`el-${el.id}-more`}
            onClick={onExpand}
          >
            <ChevronDown className={expanded ? "rotate-180" : undefined} />
            Thêm tùy chọn
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          disabled={first}
          onClick={() => onMove(-1)}
          aria-label={`Đưa ${label} lên`}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          disabled={last}
          onClick={() => onMove(1)}
          aria-label={`Đưa ${label} xuống`}
        >
          <ArrowDown />
        </Button>
        {!!targets.length && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                aria-label={`Chuyển ${label} vào bộ sưu tập…`}
              >
                <FolderInput />
                <span className="hidden sm:inline">Vào bộ sưu tập</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Chuyển vào bộ sưu tập</DropdownMenuLabel>
              {targets.map((c) => (
                <DropdownMenuItem key={c.id} onSelect={() => onMoveInto(c)}>
                  <Folder />
                  {c.props.title?.trim() || "Chưa đặt tên"}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {onTakeOut && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={onTakeOut}
            aria-label={`Đưa ${label} ra ngoài ${parent ? collectionName(parent) : "bộ sưu tập"}`}
          >
            <FolderOutput />
            <span className="hidden sm:inline">Đưa ra ngoài</span>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto text-muted-foreground hover:text-destructive"
          onClick={onRemove}
          aria-label={`Xóa ${label}`}
        >
          <Trash2 />
        </Button>
      </div>
      {expanded && !legacy && (
        <div
          id={`el-${el.id}-more`}
          className="grid gap-3 border-t px-3 pt-3 pb-4"
        >
          <ElementFields
            el={el}
            skip={[title?.key, url?.key]}
            nested={!!parent}
            update={update}
          />
        </div>
      )}
    </li>
  );
}

/** The registry fields a card doesn't edit in place (`skip`), plus "Bố cục". */
function ElementFields({
  el,
  skip,
  nested,
  update,
}: {
  el: Editable;
  skip: (string | undefined)[];
  /** Inside a collection: the collection's layout applies, so no "Bố cục". */
  nested: boolean;
  update: UpdateDraft;
}) {
  const spec = ELEMENTS[el.type];
  const props = el.props as Record<string, unknown>;
  const edit = (fn: (target: Editable) => void) =>
    editElement(update, el.id, fn);
  const fields: ReactNode[] = spec.fields
    .filter((field) => !skip.includes(field.key))
    .map((field) => (
      <Field
        key={field.key}
        id={`el-${el.id}-${field.key}`}
        field={field}
        value={props[field.key]}
        onChange={(value) => setProp(update, el.id, field.key, value)}
      />
    ));
  if (!STANDALONE.has(el.type) && !nested) {
    const id = `el-${el.id}-layout`;
    fields.push(
      <div key="layout" className="grid gap-1.5">
        <Label htmlFor={id}>Bố cục</Label>
        <Select
          value={el.styles.layout ?? "stack"}
          onValueChange={(value) =>
            edit((t) => {
              if (value === "stack") delete t.styles.layout;
              else t.styles.layout = value as (typeof LAYOUTS)[number];
            })
          }
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LAYOUTS.map((l) => (
              <SelectItem key={l} value={l}>
                {LAYOUT_LABELS[l]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Các phần tử liền nhau cùng bố cục được xếp chung một nhóm.
        </p>
      </div>,
    );
  }
  return (
    <>
      {spec.hint && (
        <p className="text-xs text-muted-foreground">{spec.hint}</p>
      )}
      {el.type === "profile" && (
        <p className="text-xs text-muted-foreground">
          Sửa tên, ảnh và mô tả ở phần hồ sơ phía trên.
        </p>
      )}
      {el.type === "social-links" && (
        <p className="text-xs text-muted-foreground">
          Thêm hoặc xóa liên kết bằng nút bút chì cạnh biểu tượng mạng xã hội ở
          phần hồ sơ.
        </p>
      )}
      {fields}
    </>
  );
}

function Field({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: ElementField;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const text = typeof value === "string" ? value : "";
  if (field.kind === "toggle")
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          id={id}
          type="checkbox"
          className="size-4 accent-primary"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked || undefined)}
        />
        {field.label}
      </label>
    );
  if (field.kind === "select")
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{field.label}</Label>
        <Select value={text || undefined} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder="Chọn" />
          </SelectTrigger>
          <SelectContent>
            {field.options?.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  // Same rule as the save action (UrlSchema), shown while typing.
  const bad =
    (field.kind === "url" || field.kind === "image") &&
    !UrlSchema.safeParse(text).success;
  const error = bad ? (
    <p id={id + "-error"} className="text-xs text-destructive">
      {URL_ERROR}
    </p>
  ) : null;
  if (field.kind === "image")
    return (
      <div className="grid gap-1.5">
        <ImageField
          id={id}
          label={field.label}
          value={text}
          onChange={onChange}
        />
        {error}
      </div>
    );
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      {field.kind === "textarea" ? (
        <Textarea
          id={id}
          rows={2}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          type={field.kind === "url" ? "url" : "text"}
          placeholder={field.placeholder}
          value={text}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? id + "-error" : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {error}
    </div>
  );
}
