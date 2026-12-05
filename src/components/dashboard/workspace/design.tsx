import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Rows3 } from "lucide-react";
import { STYLES, resolveStyle } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/dashboard/panel";
import { cn } from "@/lib/utils";
import { takeDesignScreen } from "./design-screen";
import type { UpdateDraft } from "./products";
import {
  BUTTON_STYLE_LABELS,
  ButtonsScreen,
  ColorsScreen,
  HeaderScreen,
  LAYOUT_LABELS,
  LayoutThumb,
  PageLayoutScreen,
  TextScreen,
  ThemeScreen,
  WALLPAPER_LABELS,
  WallpaperScreen,
  WallpaperSwatch,
  fontStack,
  headerLayoutOf,
  isCustom,
  ROUNDNESS,
  onColor,
  roundnessOf,
  scaleLabel,
  type ScreenProps,
} from "./design/screens";

export { pickStyle, setHeaderLayout } from "./design/screens";

type Row = {
  label: string;
  value?: string;
  tile: ReactNode;
  Screen: (props: ScreenProps) => ReactNode;
};
type ScreenId =
  "theme" | "header" | "wallpaper" | "buttons" | "text" | "colors" | "layout";

/** Menu rows and their sub-screens (Linktree-style): every Design control lives in exactly one sub-screen. */
export function designRows(draft: PageView): Record<ScreenId, Row> {
  const theme = resolveStyle(draft);
  const ink = theme.ink ?? onColor(theme.bg);
  const layout = headerLayoutOf(draft);
  return {
    theme: {
      label: "Chủ đề",
      value: isCustom(draft.style) ? "Tùy chỉnh" : STYLES[draft.styleId].name,
      tile: (
        <span
          className="relative block size-full p-1 text-xs font-medium"
          style={{
            background: theme.bg,
            color: ink,
            fontFamily: fontStack(theme.font),
          }}
        >
          Aa
          <span
            className="absolute right-0 bottom-0 size-1/2 rounded-tl-lg"
            style={{ background: theme.accent }}
          />
        </span>
      ),
      Screen: ThemeScreen,
    },
    header: {
      label: "Header",
      value: LAYOUT_LABELS[layout],
      tile: (
        <span className="grid size-full place-items-center bg-muted">
          <LayoutThumb layout={layout} small />
        </span>
      ),
      Screen: HeaderScreen,
    },
    wallpaper: {
      label: "Hình nền",
      value: WALLPAPER_LABELS[theme.wallpaper?.type ?? "fill"],
      tile: (
        <WallpaperSwatch
          draft={draft}
          wallpaper={theme.wallpaper}
          className="size-full"
        />
      ),
      Screen: WallpaperScreen,
    },
    buttons: {
      label: "Nút",
      value: `${BUTTON_STYLE_LABELS[theme.buttonStyle]} · ${ROUNDNESS[roundnessOf(theme)].label}`,
      tile: (
        <span className="grid size-full place-items-center bg-muted">
          <span
            className={cn(
              "h-3 w-6",
              theme.button === "pill" ? "rounded-full" : "rounded-sm",
            )}
            style={{ background: theme.accent }}
          />
        </span>
      ),
      Screen: ButtonsScreen,
    },
    text: {
      label: "Chữ",
      value: theme.font,
      tile: (
        <span
          className="grid size-full place-items-center bg-muted text-base"
          style={{ fontFamily: fontStack(theme.font) }}
        >
          Aa
        </span>
      ),
      Screen: TextScreen,
    },
    colors: {
      label: "Màu sắc",
      tile: (
        <span className="grid size-full grid-cols-3">
          {[theme.bg, theme.accent, ink].map((c, i) => (
            <span key={i} style={{ background: c }} />
          ))}
        </span>
      ),
      Screen: ColorsScreen,
    },
    layout: {
      label: "Bố cục trang",
      value: `${scaleLabel(draft.style, "spacing")} · ${scaleLabel(draft.style, "width")}`,
      tile: (
        <span className="grid size-full place-items-center bg-muted">
          <Rows3 className="size-4" />
        </span>
      ),
      Screen: PageLayoutScreen,
    },
  };
}

/** V2-57: the page's theme controls (styleId + `style` overrides) as a menu of rows that open sub-screens. */
export function Design({
  draft,
  update,
  locked,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
}) {
  // Opened from "Chỉnh sửa header" on the Content tab: start on that sub-screen. The URL never carries it.
  const [open, setOpen] = useState<ScreenId | null>(takeDesignScreen);
  const heading = useRef<HTMLHeadingElement>(null);
  const rowRefs = useRef<Partial<Record<ScreenId, HTMLButtonElement | null>>>(
    {},
  );
  const returnTo = useRef<ScreenId | null>(null);
  useEffect(() => {
    if (open) heading.current?.focus();
    else if (returnTo.current) rowRefs.current[returnTo.current]?.focus();
  }, [open]);
  const back = () => {
    returnTo.current = open;
    setOpen(null);
  };

  const rows = designRows(draft);
  const row = (id: ScreenId) => {
    const { label, value, tile } = rows[id];
    return (
      <Button
        key={id}
        ref={(el) => {
          rowRefs.current[id] = el;
        }}
        type="button"
        variant="outline"
        onClick={() => setOpen(id)}
        className="h-auto w-full justify-start gap-3 rounded-lg bg-card p-2.5 text-left font-normal hover:bg-muted/50"
      >
        <span
          aria-hidden
          className="size-10 shrink-0 overflow-hidden rounded-md border"
        >
          {tile}
        </span>
        <span className="flex-1 text-sm font-medium">{label}</span>
        {value && (
          <span className="truncate text-xs text-muted-foreground">
            {value}
          </span>
        )}
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Button>
    );
  };

  if (open) {
    const { label, Screen } = rows[open];
    return (
      <Panel>
        <div
          className="grid gap-4"
          onKeyDown={(e) => {
            // React bubbles keys from portals (dialogs, selects) here too: their Escape only closes them.
            if (
              e.key === "Escape" &&
              e.currentTarget.contains(e.target as Node)
            ) {
              e.preventDefault();
              back();
            }
          }}
        >
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Quay lại"
              onClick={back}
            >
              <ChevronLeft />
            </Button>
            <h3
              ref={heading}
              tabIndex={-1}
              className="text-base font-semibold tracking-tight outline-none"
            >
              {label}
            </h3>
          </div>
          <Screen draft={draft} update={update} locked={locked} />
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="Giao diện">
      <div className="grid gap-3">
        {row("theme")}
        <h3 className="mt-3 text-sm font-semibold">Tùy chỉnh</h3>
        {(
          [
            "header",
            "wallpaper",
            "buttons",
            "text",
            "colors",
            "layout",
          ] as const
        ).map(row)}
      </div>
    </Panel>
  );
}
