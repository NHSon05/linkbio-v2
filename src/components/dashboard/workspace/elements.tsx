"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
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
  ChevronDown,
  GripVertical,
  Plus,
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
import { ELEMENTS, type ElementField } from "@/lib/elements/registry";
import {
  addElement,
  canAdd,
  headerLength,
  limitProblem,
  moveElement,
  removeElement,
  reorderElements,
  toggleVisible,
} from "@/lib/elements/list";
import {
  ELEMENT_TYPES,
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
import { ProfileHeader } from "./profile";
import type { UpdateDraft } from "./products";

/** Types drawn on their own; the renderer ignores their `layout`. */
const STANDALONE = new Set<string>(["profile", "social-links", "catalog"]);
const LAYOUT_LABELS: Record<(typeof LAYOUTS)[number], string> = {
  stack: "Xếp chồng",
  list: "Danh sách",
  grid: "Lưới 2 cột",
  slide: "Trượt ngang",
};
const URL_ERROR = "Chỉ dùng liên kết http(s) hoặc đường dẫn bắt đầu bằng /.";
const urlProblem = (value: string) =>
  UrlSchema.safeParse(value).success ? null : URL_ERROR;

type Editable = Exclude<Element, { type: "legacy" }>;

/** The field a card edits in place as its title: the registry's first text field. */
const titleField = (type: ElementType) =>
  ELEMENTS[type].fields.find((f) => f.kind === "text" || f.kind === "textarea");
/** The field a card edits in place under its title: the registry's first URL field. */
const urlField = (type: ElementType) =>
  ELEMENTS[type].fields.find((f) => f.kind === "url");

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

const editElement = (
  update: UpdateDraft,
  id: string,
  fn: (target: Editable) => void,
) =>
  update((d) => {
    const target = d.elements.find((e) => e.id === id);
    if (target && target.type !== "legacy") fn(target);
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

/**
 * V2-57/58, Linktree-style: the page's one ordered element list. Leading profile/social-links elements form the fixed
 * profile header; "+ Thêm" opens a picker and inserts at the top of the cards. Each card edits its title and link in
 * place, shows/hides with a switch, deletes with an undo toast, and reorders by drag handle (pointer, touch,
 * keyboard) or the up/down buttons. Other registry fields sit under "Thêm tùy chọn".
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
  // The card whose "Thêm tùy chọn" is open, and the card just added (its title opens for editing).
  const [expanded, setExpanded] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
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

  const nameOf = (item: Active | Over) => {
    const el = list.find((e) => e.id === item.id);
    return el ? elementLabel(el) : "phần tử";
  };
  const position = ({ id }: { id: UniqueIdentifier }) => {
    const i = cards.findIndex((e) => e.id === id);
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

  const change = (fn: (list: Element[]) => Element[]) =>
    update((d) => {
      d.elements = fn(d.elements);
    });
  /** Inserts `type` at the top of the cards (below the header) and returns its id. */
  function add(type: ElementType) {
    const { list: next, id } = addElement(list, type, head);
    if (!id) return undefined;
    update((d) => {
      d.elements = next;
    });
    setFresh(id);
    onSelect(id);
    return id;
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const from = list.findIndex((e) => e.id === active.id);
    const to = list.findIndex((e) => e.id === over.id);
    change((l) => reorderElements(l, from, to));
  }
  function remove(el: Element) {
    const at = list.findIndex((e) => e.id === el.id);
    change((l) => removeElement(l, el.id));
    if (selected === el.id) onSelect(null);
    addButton.current?.focus();
    toast(`Đã xóa ${elementLabel(el)}.`, {
      action: {
        label: "Hoàn tác",
        onClick: () =>
          update((d) => {
            if (!d.elements.some((e) => e.id === el.id))
              d.elements.splice(Math.min(at, d.elements.length), 0, el);
          }),
      },
    });
  }

  const cap = limitProblem(draft);
  const social = list.slice(0, head).find((e) => e.type === "social-links");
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
      <ProfileHeader
        draft={draft}
        update={update}
        locked={locked}
        social={social}
        onToggleSocial={() =>
          social && change((l) => toggleVisible(l, social.id))
        }
        onFocus={() =>
          onSelect(
            list.slice(0, head).find((e) => e.type === "profile")?.id ?? null,
          )
        }
      />
      <AddPicker
        list={list}
        disabled={locked}
        buttonRef={addButton}
        onPick={add}
      />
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
          // dnd-kit's keyboard moves and collisions assume rows of similar height: an expanded card could not
          // leave its slot with the arrow keys. Collapse it while it is dragged.
          if (active.id === expanded) setExpanded(null);
        }}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={cards.map((e) => e.id)}
          strategy={verticalListSortingStrategy}
        >
          <ol aria-label="Các phần tử của trang" className="grid gap-3">
            {cards.map((el, i) => (
              <ElementCard
                key={el.id}
                el={el}
                locked={locked}
                selected={selected === el.id}
                expanded={expanded === el.id}
                fresh={fresh === el.id}
                first={i === 0}
                last={i === cards.length - 1}
                onSelect={() => selected !== el.id && onSelect(el.id)}
                onExpand={() => setExpanded(expanded === el.id ? null : el.id)}
                onMove={(dir) => change((l) => moveElement(l, el.id, dir))}
                onVisible={() => change((l) => toggleVisible(l, el.id))}
                onRemove={() => remove(el)}
                update={update}
              />
            ))}
            {!cards.length && (
              <li className="rounded-2xl border-thick border-dashed px-3 py-3.5 text-center text-xs text-muted-foreground">
                Trang chưa có phần tử nào. Bấm “Thêm” để bắt đầu.
              </li>
            )}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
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

/** The full-width "+ Thêm" button and its element picker (all 14 registry types, searchable). */
function AddPicker({
  list,
  disabled,
  buttonRef,
  onPick,
}: {
  list: Element[];
  disabled: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onPick: (type: ElementType) => string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The element just added: focus goes into it, not back to "+ Thêm", when the dialog closes.
  const picked = useRef<string | undefined>(undefined);
  const q = query.trim().toLocaleLowerCase("vi");
  const types = ELEMENT_TYPES.filter((t) =>
    `${ELEMENTS[t].label} ${ELEMENTS[t].summary}`
      .toLocaleLowerCase("vi")
      .includes(q),
  );
  const full = list.length >= MAX_ELEMENTS;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <DialogTrigger asChild>
        <Button
          ref={buttonRef}
          size="lg"
          className="w-full rounded-full text-base"
          disabled={disabled}
        >
          <Plus />
          Thêm
        </Button>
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
            Phần tử mới được thêm lên đầu danh sách.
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
            const reason = canAdd(list, type)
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

function ElementCard({
  el,
  locked,
  selected,
  expanded,
  fresh,
  first,
  last,
  onSelect,
  onExpand,
  onMove,
  onVisible,
  onRemove,
  update,
}: {
  el: Element;
  locked: boolean;
  selected: boolean;
  expanded: boolean;
  fresh: boolean;
  first: boolean;
  last: boolean;
  onSelect: () => void;
  onExpand: () => void;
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
        "rounded-2xl bg-card text-sm shadow-soft",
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
  update,
}: {
  el: Editable;
  skip: (string | undefined)[];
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
