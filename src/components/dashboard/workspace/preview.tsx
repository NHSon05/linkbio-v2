"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { BioPage } from "@/lib/renderer/BioPage";
import type { PageView } from "@/lib/schemas/to-v2";
import { ConvertedV1Schema } from "@/lib/schemas/page-v2";
import { BrowserFrame, PhoneFrame } from "@/components/dashboard/device-frame";
import { Button } from "@/components/ui/button";
import { SortablePreview } from "./preview-sort";

type Reorder = (id: string, overId: string) => void;

export function DevicePicker({
  desktop,
  onChange,
}: {
  desktop: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Thiết bị xem trước"
      className="flex w-fit shrink-0 gap-1 rounded-full bg-card p-1 shadow-soft"
    >
      {[
        { value: false, label: "Điện thoại", Icon: Smartphone },
        { value: true, label: "Máy tính", Icon: Monitor },
      ].map(({ value, label, Icon }) => (
        <Button
          key={label}
          variant={desktop === value ? "default" : "ghost"}
          size="lg"
          aria-label={label}
          aria-pressed={desktop === value}
          onClick={() => onChange(value)}
        >
          <Icon />
          {label}
        </Button>
      ))}
    </div>
  );
}

function PreviewDevice({
  desktop,
  address,
  compact = false,
  children,
}: {
  desktop: boolean;
  address: string;
  compact?: boolean;
  children: ReactNode;
}) {
  if (desktop)
    return (
      <BrowserFrame viewport={{ width: 1440, height: 900 }} url={address}>
        {children}
      </BrowserFrame>
    );
  return compact ? (
    <div className="relative mx-auto h-[325px] w-40">
      <PhoneFrame className="absolute top-0 left-0 max-w-none origin-top-left scale-50">
        {children}
      </PhoneFrame>
    </div>
  ) : (
    <PhoneFrame className="mx-auto">{children}</PhoneFrame>
  );
}

/**
 * The in-memory v2 draft read the way the public page reads it (V2-55); the first problem when it can't be.
 * A converted v1 page over the 100-element/500-product caps still previews (ConvertedV1Schema, as the public
 * read does); the editor shows the cap message and the save action rejects it.
 */
function previewPage({ slug, ...config }: PageView): {
  page?: PageView;
  problem?: string;
} {
  const parsed = ConvertedV1Schema.safeParse(config);
  if (!parsed.success) return { problem: parsed.error.issues[0].message };
  return { page: { ...parsed.data, slug } };
}

/**
 * Scrolls the device frame (not the dashboard window, which scrollIntoView would also move) so `target` shows.
 * The desktop frame is scaled down, so screen pixels are converted back to its own pixels.
 */
function revealInFrame(target: Element) {
  let frame = target.parentElement;
  while (frame && !/(auto|scroll)/.test(getComputedStyle(frame).overflowY))
    frame = frame.parentElement;
  if (!frame) return;
  const view = frame.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  if (box.top >= view.top && box.bottom <= view.bottom) return;
  const scale = view.height / frame.clientHeight || 1;
  frame.scrollBy({
    top: (box.top - view.top - view.height / 3) / scale,
    behavior: "smooth",
  });
}

export function PreviewScreen({
  site,
  slug,
  landingUrl,
  desktop,
  compact = false,
  selected,
  onReorder,
  dragDisabled,
}: {
  site?: PageView;
  slug: string;
  landingUrl: string;
  published?: boolean;
  desktop?: boolean;
  compact?: boolean;
  title?: string;
  /** Element id to outline (V2-57), matched by the renderer's data-block-id. */
  selected?: string;
  onReorder?: Reorder;
  dragDisabled?: boolean;
}) {
  const result = useMemo(() => (site ? previewPage(site) : {}), [site]);
  // While a field is half typed (e.g. a URL), keep showing the last valid draft instead of an error screen.
  const [last, setLast] = useState<{ site?: PageView; page?: PageView }>({});
  if (result.page && last.site !== site) setLast({ site, page: result.page });
  const page = result.page ?? last.page;
  const box = useRef<HTMLDivElement>(null);
  const scrolledTo = useRef<string | undefined>(undefined);
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    for (const el of root.querySelectorAll("[data-editor-selected]"))
      el.removeAttribute("data-editor-selected");
    if (!selected) return;
    const id = CSS.escape(selected);
    const target =
      root.querySelector(`[data-preview-block="${id}"]`) ??
      root.querySelector(`[data-block-id="${id}"]`);
    target?.setAttribute("data-editor-selected", "");
    if (!target || scrolledTo.current === selected) return;
    scrolledTo.current = selected;
    revealInFrame(target);
  });
  const content = page ? (
    // Category links point at the live page; following them here would leave the editor and drop the draft.
    <div
      ref={box}
      className="contents **:data-editor-selected:outline-2 **:data-editor-selected:outline-offset-2 **:data-editor-selected:outline-primary **:data-preview-drop-target:outline-2 **:data-preview-drop-target:outline-dashed **:data-preview-drop-target:outline-offset-2 **:data-preview-drop-target:outline-brand"
      onClickCapture={(e) => {
        if ((e.target as Element).closest('a[href^="/"]:not([target])'))
          e.preventDefault();
      }}
    >
      {result.problem && (
        <p
          role="status"
          className="m-3 rounded-md bg-card p-3 text-xs text-foreground shadow-soft"
        >
          Xem trước chưa cập nhật: {result.problem}
        </p>
      )}
      {onReorder ? (
        <SortablePreview
          page={page}
          onReorder={onReorder}
          disabled={!!dragDisabled || !result.page}
        />
      ) : (
        <BioPage site={page} preview />
      )}
    </div>
  ) : (
    <p
      role="status"
      className="m-7 rounded-md bg-card p-4 text-sm text-foreground"
    >
      Không tải được bản xem trước.
      {result.problem && ` ${result.problem}`}
    </p>
  );
  if (desktop === undefined) return content;
  return (
    // The frame eases in when it first renders and when Điện thoại/Máy tính switches it (the key remounts it).
    <div
      key={desktop ? "desktop" : "phone"}
      className="duration-300 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-2"
    >
      <PreviewDevice
        desktop={desktop}
        address={new URL(landingUrl).host + "/" + slug}
        compact={compact}
      >
        {content}
      </PreviewDevice>
    </div>
  );
}

export function SitePreview({
  site,
  landingUrl,
  published = false,
  fullPage = false,
  selected,
  onReorder,
  dragDisabled,
}: {
  site: PageView;
  landingUrl: string;
  published?: boolean;
  fullPage?: boolean;
  selected?: string;
  onReorder?: Reorder;
  dragDisabled?: boolean;
}) {
  const [desktop, setDesktop] = useState(false);
  const content = (
    <PreviewScreen
      site={site}
      slug={site.slug}
      landingUrl={landingUrl}
      published={published}
      desktop={fullPage ? undefined : desktop}
      selected={selected}
      onReorder={published ? undefined : onReorder}
      dragDisabled={dragDisabled}
      title={published ? "Website đã xuất bản" : "Bản xem trước trang bio"}
    />
  );
  if (fullPage) return <main className="h-dvh w-full">{content}</main>;
  return (
    <section
      aria-label="Xem trước trang bio"
      className="grid min-w-0 justify-items-center gap-4"
    >
      <DevicePicker desktop={desktop} onChange={setDesktop} />
      <div className="w-full">{content}</div>
    </section>
  );
}
