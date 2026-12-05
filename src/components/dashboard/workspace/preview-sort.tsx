"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { GripVertical } from "lucide-react";
import { BioPage } from "@/lib/renderer/BioPage";
import { flatElements, type Element } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { cn } from "@/lib/utils";
import { elementLabel } from "./elements";

type Reorder = (id: string, overId: string) => void;

export function SortablePreview({
  page,
  onReorder,
  disabled,
}: {
  page: PageView;
  onReorder: Reorder;
  disabled: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const elements = flatElements(page.elements);
  const active = elements.find((element) => element.id === activeId);
  const name = (id: string) => {
    const element = elements.find((item) => item.id === id);
    return element ? elementLabel(element) : "khối";
  };
  const parentById = new Map<string, string | null>();
  for (const element of page.elements) {
    parentById.set(element.id, null);
    if (element.type === "collection")
      for (const child of element.children)
        parentById.set(child.id, element.id);
  }

  const collisionDetection: CollisionDetection = (args) => {
    const { active, pointerCoordinates } = args;
    if (pointerCoordinates) {
      const node = args.droppableContainers.find(({ id }) => id === active.id)
        ?.node.current;
      const viewport = node?.closest('[data-slot="preview-viewport"]');
      const bounds = viewport?.getBoundingClientRect();
      const { x, y } = pointerCoordinates;
      if (
        bounds &&
        (x < bounds.left ||
          x > bounds.right ||
          y < bounds.top ||
          y > bounds.bottom)
      )
        return [];
    }
    const droppableContainers = args.droppableContainers.filter(
      ({ id }) =>
        parentById.get(String(active.id)) === parentById.get(String(id)),
    );
    const siblings = { ...args, droppableContainers };
    return pointerCoordinates
      ? pointerWithin(siblings)
      : closestCenter(siblings);
  };

  const keyboardCoordinates: KeyboardCoordinateGetter = (
    event,
    { context },
  ) => {
    const direction =
      event.code === "ArrowUp" || event.code === "ArrowLeft"
        ? -1
        : event.code === "ArrowDown" || event.code === "ArrowRight"
          ? 1
          : 0;
    if (!direction || !context.active || !context.collisionRect) return;
    event.preventDefault();
    const active = String(context.active.id);
    const visible = new Set(
      context.droppableContainers.getEnabled().map(({ id }) => id),
    );
    const slots = elements.filter(
      ({ id }) =>
        visible.has(id) && parentById.get(active) === parentById.get(id),
    );
    const current = context.over?.id ?? active;
    const index = slots.findIndex(({ id }) => id === current);
    const target = slots[index + direction];
    const rect = target && context.droppableRects.get(target.id);
    if (!rect) return;
    // Position the active rectangle over the target's center, including unequal bento tiles.
    return {
      x: rect.left + (rect.width - context.collisionRect.width) / 2,
      y: rect.top + (rect.height - context.collisionRect.height) / 2,
    };
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  return (
    <DndContext
      id="preview-blocks"
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            "Nhấn Space để nhấc khối. Dùng phím mũi tên để di chuyển, Space để thả hoặc Esc để hủy.",
        },
        announcements: {
          onDragStart: ({ active }) => `Đã nhấc ${name(String(active.id))}.`,
          onDragOver: ({ active, over }) =>
            over && active.id !== over.id
              ? `Vị trí của ${name(String(over.id))}.`
              : undefined,
          onDragEnd: ({ active, over }) =>
            over && active.id !== over.id
              ? `Đã đổi vị trí ${name(String(active.id))}.`
              : "Giữ nguyên vị trí.",
          onDragCancel: () => "Đã hủy kéo.",
        },
      }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active, over }) => {
        setActiveId(null);
        if (!disabled && over && active.id !== over.id)
          onReorder(String(active.id), String(over.id));
      }}
    >
      <SortableContext items={elements.map((element) => element.id)}>
        <BioPage
          preview
          site={page}
          wrapPreviewBlock={(element, content, style) => (
            <PreviewBlock element={element} style={style} disabled={disabled}>
              {content}
            </PreviewBlock>
          )}
        />
      </SortableContext>
      {active &&
        createPortal(
          <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
            <span className="inline-flex max-w-56 rounded-md bg-primary px-2.5 py-1.5 text-xs text-primary-foreground shadow-md">
              <span className="truncate">{elementLabel(active)}</span>
            </span>
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}

function PreviewBlock({
  element,
  children,
  style,
  disabled,
}: {
  element: Element;
  children: ReactNode;
  style?: CSSProperties;
  disabled: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isDragging,
    isOver,
    active,
  } = useSortable({ id: element.id, disabled });
  return (
    <div
      ref={setNodeRef}
      style={style}
      data-preview-block={element.id}
      data-preview-drop-target={
        isOver && active?.id !== element.id ? "" : undefined
      }
      className={cn(
        "group/preview-block relative grid min-w-0 rounded-(--bio-radius) has-[>.col-span-full]:col-span-full",
        !disabled && "cursor-grab",
        isDragging && "opacity-50",
      )}
      onMouseDown={(event) => {
        const target = event.target as HTMLElement;
        if (
          !target.closest("[data-preview-grip]") &&
          target.closest("[data-preview-block]") === event.currentTarget
        ) {
          listeners?.onMouseDown?.(event);
        }
      }}
      onDragStart={disabled ? undefined : (event) => event.preventDefault()}
    >
      {children}
      {!disabled && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Kéo trong xem trước: ${elementLabel(element)}`}
          data-preview-grip=""
          className="absolute top-1 right-1 z-[1] grid size-7 origin-top-right scale-[var(--preview-control-scale,1)] touch-none cursor-grab place-items-center rounded-md border bg-card/95 text-foreground shadow-sm opacity-0 transition-opacity group-hover/preview-block:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100 active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}
