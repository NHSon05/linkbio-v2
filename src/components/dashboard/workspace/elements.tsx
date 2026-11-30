"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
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
  Eye,
  EyeOff,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Panel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ELEMENTS, type ElementField } from "@/lib/elements/registry";
import {
  addElement,
  canAdd,
  limitProblem,
  moveElement,
  removeElement,
  reorderElements,
  toggleVisible,
} from "@/lib/elements/list";
import {
  ELEMENT_TYPES,
  LAYOUTS,
  UrlSchema,
  type Element,
  type ElementType,
} from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { cn } from "@/lib/utils";
import { ImageField } from "./image-field";
import type { UpdateDraft } from "./products";

/** Types drawn on their own; the renderer ignores their `layout`. */
const STANDALONE = new Set<string>(["profile", "social-links", "catalog"]);
const LAYOUT_LABELS: Record<(typeof LAYOUTS)[number], string> = {
  stack: "Xếp chồng",
  list: "Danh sách",
  grid: "Lưới 2 cột",
  slide: "Trượt ngang",
};

/**
 * The library type a dragged chip carries, or undefined for an element row. Read from dnd-kit `data`, never
 * from the id: element ids are user data and may look like anything. Unknown types answer undefined.
 */
export function libraryType(
  item: { data: { current?: Record<string, unknown> | null } } | null,
): ElementType | undefined {
  const type = item?.data.current?.library;
  return typeof type === "string" && Object.hasOwn(ELEMENTS, type)
    ? (type as ElementType)
    : undefined;
}

/** Short name for lists and screen readers. */
export function elementLabel(el: Element): string {
  if (el.type === "legacy") return "Khối cũ";
  const p = el.props as Record<string, unknown>;
  const text = [p.text, p.title, p.alt].find(
    (v): v is string => typeof v === "string" && v.trim() !== "",
  );
  return text ?? ELEMENTS[el.type].label;
}

const typeLabel = (el: Element) =>
  el.type === "legacy" ? "Khối cũ" : ELEMENTS[el.type].label;

/**
 * V2-57/58: the page's one ordered element list (Gutenberg-style). Add from the library (click inserts after the
 * selected element; pointer drag inserts where dropped), edit through the registry fields, show/hide, delete,
 * and reorder by drag handle (pointer, touch, keyboard) or the up/down buttons.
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
  // The library chip being dragged, for the overlay.
  const [dragging, setDragging] = useState<ElementType | null>(null);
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

  const nameOf = (active: Active | Over) => {
    const type = libraryType(active);
    if (type) return ELEMENTS[type].label;
    const el = list.find((e) => e.id === active.id);
    return el ? elementLabel(el) : "phần tử";
  };
  const position = ({ id }: { id: UniqueIdentifier }) => {
    const i = list.findIndex((e) => e.id === id);
    return `vị trí ${i + 1} trên ${list.length}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      justLifted.current = true;
      return libraryType(active)
        ? `Đã chọn ${nameOf(active)} từ thư viện.`
        : `Đã nhấc ${nameOf(active)}, ${position(active)}.`;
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

  function add(type: ElementType, index?: number) {
    const at =
      index ??
      (selected
        ? list.findIndex((e) => e.id === selected) + 1 || list.length
        : list.length);
    const { list: next, id } = addElement(list, type, at);
    if (!id) return;
    update((d) => {
      d.elements = next;
    });
    onSelect(id);
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (!over) return;
    const to = list.findIndex((e) => e.id === over.id);
    const type = libraryType(active);
    if (type) {
      // Dropped on a row: before it, or after it when the dragged chip's centre is below the row's centre.
      const rect = active.rect.current.translated;
      const below =
        !!rect &&
        rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
      add(type, to < 0 ? list.length : to + (below ? 1 : 0));
      return;
    }
    const from = list.findIndex((e) => e.id === active.id);
    update((d) => {
      d.elements = reorderElements(d.elements, from, to);
    });
  }
  const change = (fn: (list: Element[]) => Element[]) =>
    update((d) => {
      d.elements = fn(d.elements);
    });

  const cap = limitProblem(draft);
  return (
    <Panel
      title="Nội dung trang"
      className="min-w-0"
      hint="Thứ tự ở đây là thứ tự trên trang. Kéo tay nắm bên trái hoặc dùng nút mũi tên để sắp xếp."
    >
      <DndContext
        id="element-list"
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Nhấn Space hoặc Enter để nhấc phần tử. Dùng phím mũi tên lên, xuống để di chuyển, nhấn Space hoặc Enter để thả, Esc để hủy.",
          },
        }}
        onDragStart={({ active }) => {
          setDragging(libraryType(active) ?? null);
          // dnd-kit's keyboard moves and collisions assume rows of similar height: an open row (with its
          // edit form) could not leave its slot with the arrow keys. Close it while it is dragged.
          if (active.id === selected) onSelect(null);
        }}
        onDragCancel={() => setDragging(null)}
        onDragEnd={onDragEnd}
      >
        <div className="grid gap-4">
          {cap && (
            <p
              role="alert"
              className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            >
              {cap}
            </p>
          )}
          <section aria-labelledby="element-library" className="grid gap-2">
            <h3 id="element-library" className="text-sm font-semibold">
              Thêm phần tử
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                Bấm để thêm sau phần tử đang chọn, hoặc kéo vào danh sách.
              </span>
            </h3>
            <ul className="flex flex-wrap gap-1.5">
              {ELEMENT_TYPES.map((type) => (
                <LibraryItem
                  key={type}
                  type={type}
                  disabled={locked || !canAdd(list, type)}
                  onAdd={() => add(type)}
                />
              ))}
            </ul>
          </section>
          <SortableContext
            items={list.map((e) => e.id)}
            strategy={verticalListSortingStrategy}
          >
            <ol aria-label="Các phần tử của trang" className="grid gap-2">
              {list.map((el, i) => (
                <ElementRow
                  key={el.id}
                  el={el}
                  locked={locked}
                  open={selected === el.id}
                  first={i === 0}
                  last={i === list.length - 1}
                  onToggle={() => onSelect(selected === el.id ? null : el.id)}
                  onMove={(dir) => change((l) => moveElement(l, el.id, dir))}
                  onVisible={() => change((l) => toggleVisible(l, el.id))}
                  onRemove={() => {
                    change((l) => removeElement(l, el.id));
                    if (selected === el.id) onSelect(null);
                  }}
                  update={update}
                />
              ))}
              {!list.length && (
                <li className="rounded-2xl border-thick border-dashed px-3 py-3.5 text-center text-xs text-muted-foreground">
                  Trang chưa có phần tử nào. Thêm từ thư viện ở trên.
                </li>
              )}
            </ol>
          </SortableContext>
        </div>
        <DragOverlay>
          {dragging && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-float">
              <Plus className="size-3.5" />
              {ELEMENTS[dragging].label}
            </span>
          )}
        </DragOverlay>
      </DndContext>
    </Panel>
  );
}

function LibraryItem({
  type,
  disabled,
  onAdd,
}: {
  type: ElementType;
  disabled: boolean;
  onAdd: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    // A number, so it can never equal an element id (always a string); `data` says what it is.
    id: -1 - ELEMENT_TYPES.indexOf(type),
    data: { library: type },
    disabled,
  });
  // Pointer/touch drag only: Enter and Space keep meaning "add" (the keyboard path), not "pick up".
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { onKeyDown, ...pointer } = listeners ?? {};
  const label = ELEMENTS[type].label;
  return (
    <li>
      <Button
        ref={setNodeRef}
        variant="outline"
        size="sm"
        className="touch-none rounded-full text-xs"
        disabled={disabled}
        aria-label={`Thêm ${label}`}
        aria-describedby={attributes["aria-describedby"]}
        onClick={onAdd}
        {...pointer}
      >
        <Plus />
        {label}
      </Button>
    </li>
  );
}

function ElementRow({
  el,
  locked,
  open,
  first,
  last,
  onToggle,
  onMove,
  onVisible,
  onRemove,
  update,
}: {
  el: Element;
  locked: boolean;
  open: boolean;
  first: boolean;
  last: boolean;
  onToggle: () => void;
  onMove: (dir: -1 | 1) => void;
  onVisible: () => void;
  onRemove: () => void;
  update: UpdateDraft;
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
  return (
    <li
      ref={setNodeRef}
      data-element-id={el.id}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "rounded-2xl bg-card text-sm shadow-soft",
        !el.visible && "opacity-60",
        open && "ring-2 ring-primary",
        isDragging && "relative z-10 shadow-float",
      )}
    >
      <div className="flex flex-wrap items-center gap-1 px-2 py-2">
        <Button
          ref={setActivatorNodeRef}
          variant="ghost"
          size="icon-sm"
          className="cursor-grab touch-none"
          {...attributes}
          {...listeners}
          aria-label={`Kéo để sắp xếp ${label}`}
        >
          <GripVertical />
        </Button>
        <Badge className="bg-olive text-[10px] tracking-[0.08em] text-olive-foreground uppercase">
          {typeLabel(el)}
        </Badge>
        <span className="min-w-20 flex-1 truncate">
          {label}
          {!el.visible && !legacy && (
            <span className="ml-1 text-xs text-muted-foreground">
              (đang ẩn)
            </span>
          )}
        </span>
        <div className="ml-auto flex">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={first}
            onClick={() => onMove(-1)}
            aria-label={`Đưa ${label} lên`}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={last}
            onClick={() => onMove(1)}
            aria-label={`Đưa ${label} xuống`}
          >
            <ArrowDown />
          </Button>
          {!legacy && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onVisible}
              aria-pressed={!el.visible}
              aria-label={el.visible ? `Ẩn ${label}` : `Hiện ${label}`}
            >
              {el.visible ? <Eye /> : <EyeOff />}
            </Button>
          )}
          <Button
            variant={open ? "secondary" : "ghost"}
            size="icon-sm"
            onClick={onToggle}
            aria-expanded={open}
            aria-label={legacy ? `Xem ${label}` : `Sửa ${label}`}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label={`Xóa ${label}`}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {open && (
        <div className="grid gap-3 border-t px-3 pt-3 pb-4">
          {legacy ? (
            <p className="text-xs text-muted-foreground">
              Khối này thuộc mẫu cũ và không còn được hỗ trợ, nên không hiện
              trên trang. Nội dung được giữ lại để không mất dữ liệu; bạn có thể
              xóa nếu không cần.
            </p>
          ) : (
            <ElementFields el={el} update={update} />
          )}
        </div>
      )}
    </li>
  );
}

function ElementFields({
  el,
  update,
}: {
  el: Exclude<Element, { type: "legacy" }>;
  update: UpdateDraft;
}) {
  const spec = ELEMENTS[el.type];
  const props = el.props as Record<string, unknown>;
  const edit = (fn: (target: Exclude<Element, { type: "legacy" }>) => void) =>
    update((d) => {
      const target = d.elements.find((e) => e.id === el.id);
      if (target && target.type !== "legacy") fn(target);
    });
  const setProp = (key: string, value: unknown) =>
    edit((t) => {
      (t.props as Record<string, unknown>)[key] = value;
    });

  const fields: ReactNode[] = spec.fields.map((field) => (
    <Field
      key={field.key}
      id={`el-${el.id}-${field.key}`}
      field={field}
      value={props[field.key]}
      onChange={(value) => setProp(field.key, value)}
    />
  ));
  if (!STANDALONE.has(el.type)) {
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
          Sửa tên, ảnh và giới thiệu ở mục Hồ sơ.
        </p>
      )}
      {el.type === "social-links" && (
        <p className="text-xs text-muted-foreground">
          Thêm hoặc xóa liên kết ở mục Mạng xã hội.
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
      Chỉ dùng liên kết http(s) hoặc đường dẫn bắt đầu bằng /.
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
