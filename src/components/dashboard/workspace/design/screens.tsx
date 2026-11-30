import { toast } from "sonner";
import {
  FONTS,
  HEADER_LAYOUTS,
  STYLES,
  STYLE_IDS,
  resolveStyle,
  type StyleId,
  type StyleOverrides,
} from "@/lib/schemas/page-v2";
import { luminance } from "@/lib/schemas/site";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/dashboard/segmented";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { UpdateDraft } from "../products";

export type ScreenProps = {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
};

const NONE = "__none";
// V2-06: the middle option is the template default, stored as "no value".
export const SCALES = {
  fontSize: {
    label: "Cỡ chữ",
    options: [
      { value: "sm", label: "Nhỏ" },
      { value: "md", label: "Vừa" },
      { value: "lg", label: "Lớn" },
    ],
  },
  spacing: {
    label: "Khoảng cách",
    options: [
      { value: "compact", label: "Gọn" },
      { value: "normal", label: "Vừa" },
      { value: "relaxed", label: "Thoáng" },
    ],
  },
  width: {
    label: "Độ rộng nội dung",
    options: [
      { value: "narrow", label: "Hẹp" },
      { value: "normal", label: "Vừa" },
      { value: "wide", label: "Rộng" },
    ],
  },
} as const;
type ScaleKey = keyof typeof SCALES;

/** The label of a scale's current value (the middle option when unset). */
export const scaleLabel = (style: StyleOverrides, key: ScaleKey) => {
  const { options } = SCALES[key];
  return (options.find((o) => o.value === style[key]) ?? options[1]).label;
};

// "ink" only shows for styles that define it (Bento) or when the page already overrides it.
const COLOR_LABELS = { bg: "Nền", accent: "Màu nhấn", ink: "Màu đậm" } as const;
export const BUTTON_LABELS = { pill: "Bo tròn", rounded: "Bo góc" } as const;

export const fontStack = (font: string) =>
  `"${font}", var(--font-sora), system-ui, sans-serif`;
/** Readable text on `bg` (same threshold as the renderer's dark check). */
export const onColor = (bg: string) =>
  luminance(bg) < 0.5 ? "#F7F7F7" : "#282828";

// ---------- Theme (styleId) ----------
/** Style-owned overrides, cleared when the style changes (ARCHITECTURE §11a "Switching style"). */
const STYLE_KEYS = [
  "bg",
  "accent",
  "ink",
  "font",
  "radius",
  "button",
  "look",
] as const;

/** True when the page overrides any style-owned token, so it no longer matches its style. */
export const isCustom = (style: StyleOverrides) =>
  STYLE_KEYS.some((k) => style[k] !== undefined);

/** Sets `styleId` and clears the style-owned overrides; fontSize/spacing/width and elements stay. */
export function pickStyle(draft: PageView, id: StyleId) {
  draft.styleId = id;
  for (const k of STYLE_KEYS) delete draft.style[k];
}

export function ThemeScreen({ draft, update, locked }: ScreenProps) {
  const custom = isCustom(draft.style);
  function pick(id: StyleId) {
    if (id === draft.styleId && !custom) return;
    const prevId = draft.styleId;
    const prev = Object.fromEntries(
      STYLE_KEYS.filter((k) => draft.style[k] !== undefined).map((k) => [
        k,
        draft.style[k],
      ]),
    );
    update((d) => pickStyle(d, id));
    toast(`Đã đổi sang chủ đề ${STYLES[id].name}.`, {
      action: {
        label: "Hoàn tác",
        onClick: () =>
          update((d) => {
            pickStyle(d, prevId);
            Object.assign(d.style, prev);
          }),
      },
    });
  }
  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">
        Đổi chủ đề sẽ đặt lại màu, phông chữ và kiểu nút bạn đã chỉnh.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {STYLE_IDS.map((id) => {
          const s = STYLES[id];
          const active = id === draft.styleId && !custom;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={locked}
              onClick={() => pick(id)}
              className={cn(
                "grid gap-2 rounded-lg border bg-muted/40 p-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                active && "bg-card ring-2 ring-primary",
              )}
            >
              <span
                aria-hidden
                className="grid h-24 place-items-center content-center gap-2 rounded-md border"
                style={{ background: s.bg, color: s.ink ?? onColor(s.bg) }}
              >
                <span
                  className="text-xl font-semibold"
                  style={{ fontFamily: fontStack(s.font) }}
                >
                  Aa
                </span>
                <span
                  className={cn(
                    "h-3 w-14",
                    s.button === "pill" ? "rounded-full" : "rounded-sm",
                  )}
                  style={{ background: s.accent }}
                />
              </span>
              {s.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Header ----------
export type HeaderLayout = (typeof HEADER_LAYOUTS)[number];
export const LAYOUT_LABELS: Record<HeaderLayout, string> = {
  classic: "Classic",
  hero: "Hero",
  burst: "Burst",
};
// Decorative swatch for the thumbnails (not the page's colours).
const SWATCH = "bg-[conic-gradient(#f9a8d4,#c4b5fd,#93c5fd,#fde68a,#f9a8d4)]";
const BURST_THUMB =
  "polygon(50% 0%,61% 11%,75% 7%,79% 21%,93% 25%,89% 39%,100% 50%,89% 61%,93% 75%,79% 79%,75% 93%,61% 89%,50% 100%,39% 89%,25% 93%,21% 79%,7% 75%,11% 61%,0% 50%,11% 39%,7% 25%,21% 21%,25% 7%,39% 11%)";
const OPTION =
  "h-auto flex-1 flex-col gap-2 rounded-lg! border bg-muted/40 px-2 py-3 text-sm font-medium hover:bg-muted data-[state=on]:bg-card data-[state=on]:ring-2 data-[state=on]:ring-primary";

/** The header layout lives on the profile element (missing = classic); returns false when the page has none. */
export function setHeaderLayout(draft: PageView, layout: HeaderLayout) {
  const el = draft.elements.find((e) => e.type === "profile");
  if (el?.type !== "profile") return false;
  if (layout === "classic") delete el.props.headerLayout;
  else el.props.headerLayout = layout;
  return true;
}

export const headerLayoutOf = (draft: PageView): HeaderLayout => {
  const el = draft.elements.find((e) => e.type === "profile");
  return (el?.type === "profile" && el.props.headerLayout) || "classic";
};

export function LayoutThumb({
  layout,
  small,
}: {
  layout: HeaderLayout;
  small?: boolean;
}) {
  if (layout === "hero")
    return (
      <span
        className={cn(
          "rounded-md mask-b-from-40%",
          small ? "h-6 w-8" : "h-12 w-16",
          SWATCH,
        )}
      />
    );
  return (
    <span
      className={cn(
        small ? "size-6" : "size-12",
        SWATCH,
        layout === "classic" && "rounded-full",
      )}
      style={layout === "burst" ? { clipPath: BURST_THUMB } : undefined}
    />
  );
}

export function HeaderScreen({ draft, update, locked }: ScreenProps) {
  const hasProfile = draft.elements.some((e) => e.type === "profile");
  return (
    <div className="grid gap-3">
      {!hasProfile && (
        <p className="text-xs text-muted-foreground">
          Trang chưa có phần Hồ sơ nên luôn dùng bố cục Classic.
        </p>
      )}
      <ToggleGroup
        type="single"
        aria-label="Bố cục header"
        className="w-full"
        value={headerLayoutOf(draft)}
        disabled={locked || !hasProfile}
        onValueChange={(value) =>
          value && update((d) => void setHeaderLayout(d, value as HeaderLayout))
        }
      >
        {HEADER_LAYOUTS.map((l) => (
          <ToggleGroupItem key={l} value={l} className={OPTION}>
            <LayoutThumb layout={l} />
            {LAYOUT_LABELS[l]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

// ---------- Colours ----------
function ColorField({
  draft,
  update,
  k,
}: Omit<ScreenProps, "locked"> & { k: keyof typeof COLOR_LABELS }) {
  const value = resolveStyle(draft)[k];
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`theme-${k}`}>{COLOR_LABELS[k]}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={`theme-${k}`}
          type="color"
          className="w-16 rounded-full p-1"
          value={value ?? "#282828"}
          onChange={(e) =>
            update((d) => {
              d.style[k] = e.target.value;
            })
          }
        />
        {draft.style[k] && (
          <Button
            variant="link"
            size="xs"
            onClick={() =>
              update((d) => {
                delete d.style[k];
              })
            }
          >
            Đặt lại
          </Button>
        )}
      </div>
    </div>
  );
}

const defaultsHint = (draft: PageView) => (
  <p className="text-xs text-muted-foreground">
    Để trống = mặc định của chủ đề {STYLES[draft.styleId].name}.
  </p>
);

export function WallpaperScreen({ draft, update }: ScreenProps) {
  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">Màu nền phủ toàn trang.</p>
      <ColorField draft={draft} update={update} k="bg" />
    </div>
  );
}

export function ColorsScreen({ draft, update }: ScreenProps) {
  const keys =
    STYLES[draft.styleId].ink || draft.style.ink
      ? (["bg", "accent", "ink"] as const)
      : (["bg", "accent"] as const);
  return (
    <div className="grid gap-3">
      {defaultsHint(draft)}
      <div className="grid grid-cols-2 gap-3">
        {keys.map((k) => (
          <ColorField key={k} draft={draft} update={update} k={k} />
        ))}
      </div>
    </div>
  );
}

// ---------- Buttons ----------
const clampRadius = (v: string) =>
  Math.min(40, Math.max(0, Math.round(Number(v) || 0)));

export function ButtonsScreen({ draft, update }: ScreenProps) {
  const base = STYLES[draft.styleId];
  const theme = resolveStyle(draft);
  return (
    <div className="grid gap-4">
      {defaultsHint(draft)}
      <div className="grid gap-1.5">
        <Label id="theme-button">Kiểu nút</Label>
        <Segmented
          aria-labelledby="theme-button"
          className="w-fit"
          options={[
            { value: "pill", label: BUTTON_LABELS.pill },
            { value: "rounded", label: BUTTON_LABELS.rounded },
          ]}
          value={theme.button}
          onValueChange={(value) =>
            update((d) => {
              if (value === base.button) delete d.style.button;
              else d.style.button = value;
            })
          }
        />
      </div>
      <div className="grid max-w-40 gap-1.5">
        <Label htmlFor="theme-radius">Bo góc (px)</Label>
        <Input
          id="theme-radius"
          type="number"
          min={0}
          max={40}
          value={draft.style.radius ?? ""}
          placeholder={String(base.radius)}
          onChange={(e) =>
            update((d) => {
              if (e.target.value === "") delete d.style.radius;
              else d.style.radius = clampRadius(e.target.value);
            })
          }
        />
      </div>
    </div>
  );
}

// ---------- Text and layout ----------
function Scale({
  draft,
  update,
  k,
}: Omit<ScreenProps, "locked"> & { k: ScaleKey }) {
  const { label, options } = SCALES[k];
  return (
    <div className="grid gap-1.5">
      <Label id={`theme-${k}`}>{label}</Label>
      <Segmented
        aria-labelledby={`theme-${k}`}
        className="w-fit"
        options={[...options]}
        value={draft.style[k] ?? options[1].value}
        onValueChange={(value) =>
          update((d) => {
            if (value === options[1].value) delete d.style[k];
            else (d.style as Record<string, string>)[k] = value;
          })
        }
      />
    </div>
  );
}

export function TextScreen({ draft, update, locked }: ScreenProps) {
  const base = STYLES[draft.styleId];
  return (
    <div className="grid gap-4">
      <ToggleGroup
        type="single"
        aria-label="Phông chữ"
        className="grid w-full grid-cols-3"
        value={draft.style.font ?? NONE}
        disabled={locked}
        onValueChange={(value) =>
          value &&
          update((d) => {
            if (value === NONE) delete d.style.font;
            else d.style.font = value as (typeof FONTS)[number];
          })
        }
      >
        {[NONE, ...FONTS].map((f) => (
          <ToggleGroupItem key={f} value={f} className={OPTION}>
            <span
              className="text-2xl font-semibold"
              style={{ fontFamily: fontStack(f === NONE ? base.font : f) }}
            >
              Aa
            </span>
            <span className="text-xs">
              {f === NONE ? `Mặc định (${base.font})` : f}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Scale draft={draft} update={update} k="fontSize" />
    </div>
  );
}

export function PageLayoutScreen({ draft, update }: ScreenProps) {
  return (
    <div className="grid gap-4">
      <Scale draft={draft} update={update} k="spacing" />
      <Scale draft={draft} update={update} k="width" />
    </div>
  );
}
