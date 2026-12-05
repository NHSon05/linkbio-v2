import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  BUTTON_SHADOWS,
  BUTTON_STYLES,
  ColorSchema,
  FONTS,
  HEADER_LAYOUTS,
  STYLES,
  STYLE_IDS,
  defaultHeaderLayout,
  resolveStyle,
  type Font,
  type HeaderLayout,
  type ResolvedStyle,
  type StyleId,
  type StyleOverrides,
  GRADIENT_PRESETS,
  GRADIENT_PRESET_IDS,
  PATTERN_IDS,
  WALLPAPER_TYPES,
  type GradientPreset,
  type PatternId,
  type Wallpaper,
  type WallpaperType,
} from "@/lib/schemas/page-v2";
import { gradientStops, wallpaperCss } from "@/lib/renderer/wallpaper";
import {
  Clapperboard,
  Image as ImageIcon,
  LoaderCircle,
  Upload,
  UserRound,
} from "lucide-react";
import { ImageField, useImageUpload } from "../image-field";
import { imageSrc } from "../profile";
import { SocialRows } from "../social-links";
import { luminance } from "@/lib/schemas/site";
import type { PageView } from "@/lib/schemas/to-v2";
import { BioPage, fontStack } from "@/lib/renderer/BioPage";
import { Thumbnail } from "../template-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/dashboard/segmented";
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
import { cn } from "@/lib/utils";
import type { UpdateDraft } from "../products";

export type ScreenProps = {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
};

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

export { fontStack };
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
  "buttonStyle",
  "buttonShadow",
  "buttonText",
  "text",
  "title",
  "titleFont",
  "wallpaper",
] as const;

/** True when the page overrides any style-owned token, so it no longer matches its style. */
export const isCustom = (style: StyleOverrides) =>
  STYLE_KEYS.some((k) => style[k] !== undefined);

/** Sets `styleId` and clears the style-owned overrides; fontSize/spacing/width and elements stay. */
export function pickStyle(draft: PageView, id: StyleId) {
  draft.styleId = id;
  for (const k of STYLE_KEYS) delete draft.style[k];
}

/** A copy of the draft with theme `id` applied, for its preview card. */
function withStyle(draft: PageView, id: StyleId): PageView {
  const copy = structuredClone(draft);
  pickStyle(copy, id);
  return copy;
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
      <p className="text-sm text-muted-foreground">
        Đổi chủ đề sẽ đặt lại màu, phông chữ và kiểu nút bạn đã chỉnh.
      </p>
      <div className="grid grid-cols-2 gap-3">
        {STYLE_IDS.map((id) => {
          const s = STYLES[id];
          const active = id === draft.styleId && !custom;
          return (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-pressed={active}
              disabled={locked}
              onClick={() => pick(id)}
              className={cn(
                "grid h-auto justify-normal gap-2 rounded-lg border-border bg-muted/40 p-2 hover:bg-muted",
                active && "bg-card ring-2 ring-primary",
              )}
            >
              {/* The user's own page in this theme, as pickStyle would leave it. */}
              <Thumbnail className="aspect-[3/4] rounded-md">
                <BioPage site={withStyle(draft, id)} preview />
              </Thumbnail>
              {s.name}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Header ----------
export const LAYOUT_LABELS: Record<HeaderLayout, string> = {
  classic: "Classic",
  hero: "Hero",
  burst: "Burst",
  cover: "Ảnh bìa",
};
/** "Ảnh bìa" is no longer offered; pages and the Lá xanh theme that use it keep rendering it. */
const PICKABLE_LAYOUTS = HEADER_LAYOUTS.filter((l) => l !== "cover");
// Decorative swatch for the thumbnails (not the page's colours).
const SWATCH = "bg-[conic-gradient(#f9a8d4,#c4b5fd,#93c5fd,#fde68a,#f9a8d4)]";
const BURST_THUMB =
  "polygon(50% 0%,61% 11%,75% 7%,79% 21%,93% 25%,89% 39%,100% 50%,89% 61%,93% 75%,79% 79%,75% 93%,61% 89%,50% 100%,39% 89%,25% 93%,21% 79%,7% 75%,11% 61%,0% 50%,11% 39%,7% 25%,21% 21%,25% 7%,39% 11%)";
const OPTION =
  "h-auto flex-1 flex-col gap-2 rounded-lg! border bg-muted/40 px-2 py-3 text-sm font-medium hover:bg-muted data-[state=on]:bg-card data-[state=on]:ring-2 data-[state=on]:ring-primary";

/** The header layout lives on the profile element. Its default follows the current theme. */
export function setHeaderLayout(draft: PageView, layout: HeaderLayout) {
  const el = draft.elements.find((e) => e.type === "profile");
  if (el?.type !== "profile") return false;
  if (layout === defaultHeaderLayout(draft.styleId))
    delete el.props.headerLayout;
  else el.props.headerLayout = layout;
  return true;
}

export const headerLayoutOf = (draft: PageView): HeaderLayout => {
  const el = draft.elements.find((e) => e.type === "profile");
  if (el?.type !== "profile") return "classic";
  return el.props.headerLayout ?? defaultHeaderLayout(draft.styleId);
};

export function LayoutThumb({
  layout,
  small,
}: {
  layout: HeaderLayout;
  small?: boolean;
}) {
  if (layout === "cover")
    return (
      <span
        className={cn(
          "relative grid justify-items-center",
          small ? "h-6 w-8" : "h-12 w-16",
        )}
      >
        <span
          className={cn(
            "h-3/4 w-full rounded rounded-tr-xl rounded-bl-xl",
            SWATCH,
          )}
        />
        <span
          className={cn(
            "absolute bottom-0 rounded-full bg-white ring-1 ring-black/10",
            small ? "size-3" : "size-5",
          )}
        />
      </span>
    );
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
        <p className="text-sm text-muted-foreground">
          Thêm phần Hồ sơ để chọn bố cục header.
        </p>
      )}
      <ToggleGroup
        type="single"
        aria-label="Bố cục header"
        className={OPTION_GRID}
        value={headerLayoutOf(draft)}
        disabled={locked || !hasProfile}
        onValueChange={(value) =>
          value && update((d) => void setHeaderLayout(d, value as HeaderLayout))
        }
      >
        {PICKABLE_LAYOUTS.map((l) => (
          <ToggleGroupItem key={l} value={l} className={OPTION}>
            <LayoutThumb layout={l} />
            {LAYOUT_LABELS[l]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="mt-3 grid gap-4 border-t pt-4">
        <AvatarField draft={draft} update={update} locked={locked} />
        <div className="grid gap-1.5">
          <Label htmlFor="header-title" className={SECTION_LABEL}>
            Tên
          </Label>
          <Input
            id="header-title"
            value={draft.profile.title}
            maxLength={300}
            disabled={locked}
            onChange={(e) =>
              update((d) => {
                d.profile.title = e.target.value;
              })
            }
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="header-bio" className={SECTION_LABEL}>
            Bio
          </Label>
          <Textarea
            id="header-bio"
            value={draft.profile.subtitle ?? ""}
            maxLength={300}
            rows={3}
            disabled={locked}
            onChange={(e) =>
              update((d) => {
                // profile.subtitle is one line on the page: line breaks become spaces.
                d.profile.subtitle = e.target.value.replace(/\r?\n/g, " ");
              })
            }
          />
        </div>
        <div
          role="group"
          aria-labelledby="header-socials"
          className="grid gap-1.5"
        >
          <Label id="header-socials" className={SECTION_LABEL}>
            Mạng xã hội
          </Label>
          <SocialRows draft={draft} update={update} locked={locked} />
        </div>
        <TitleStyleFields draft={draft} update={update} locked={locked} />
      </div>
    </div>
  );
}

// Header screen section titles: one step above the row labels (text-sm).
const SECTION_LABEL = "text-base font-semibold";

/** The profile picture: preview, upload or replace (Storage, same checks as the Content tab), remove. */
function AvatarField({ draft, update, locked }: ScreenProps) {
  const set = (url: string) =>
    update((d) => {
      d.profile.avatar = url || undefined;
    });
  const upload = useImageUpload(set, "Ảnh đại diện");
  const src = imageSrc(draft.profile.avatar);
  return (
    <div role="group" aria-labelledby="header-avatar" className="grid gap-1.5">
      <Label id="header-avatar" className={SECTION_LABEL}>
        Ảnh đại diện
      </Label>
      <div className="flex items-center gap-3">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground">
          {src ? (
            /* eslint-disable-next-line @next/next/no-img-element -- user images come from many hosts. */
            <img alt="" src={src} className="size-full object-cover" />
          ) : (
            <UserRound className="size-7" />
          )}
        </span>
        {upload.canUpload && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={locked || upload.uploading}
            onClick={() => upload.file.current?.click()}
          >
            {upload.uploading ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Upload />
            )}
            {upload.uploading ? "Đang tải…" : src ? "Đổi ảnh" : "Tải ảnh"}
          </Button>
        )}
        {draft.profile.avatar && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={locked}
            onClick={() => set("")}
          >
            Xóa ảnh
          </Button>
        )}
        {upload.picker}
      </div>
    </div>
  );
}

// ---------- Colours ----------
type ColorKey = "bg" | "accent" | "ink" | "buttonText" | "text" | "title";

/** The colour each field draws with now: the override, else what the renderer derives (BioPage). */
export function effectiveColors(draft: PageView): Record<ColorKey, string> {
  const t = resolveStyle(draft);
  const text = t.text ?? onColor(t.bg);
  return {
    bg: t.bg,
    accent: t.accent,
    ink: t.ink ?? "#282828",
    text,
    title: t.title ?? text,
    buttonText:
      t.buttonText ??
      (t.buttonStyle === "outline"
        ? t.accent
        : t.buttonStyle === "glass" || t.look === "bento"
          ? text
          : "#282828"),
  };
}

/** Label on the left, control on the right (the Linktree-style sub-screen row). */
function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="grid gap-0.5">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hint}
      </div>
      {children}
    </div>
  );
}

type ChipProps = {
  locked: boolean;
  label: string;
  /** The colour drawn now. */
  value: string;
  set: (color: string) => void;
  /** Clears the override; missing = nothing to reset. */
  reset?: () => void;
};

/** Swatch (opens the native colour picker) + editable #rrggbb field + "Đặt lại" to clear the override. */
function ColorChip({
  locked,
  label,
  value,
  set: setColor,
  reset,
  id,
}: ChipProps & { id: string }) {
  // The text being typed while it is not a valid colour yet; null = show the current value.
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && !ColorSchema.safeParse(typed).success;
  const set = (v: string) => setColor(v.toLowerCase());
  return (
    <div className="grid justify-items-end gap-1">
      <div className="flex items-center gap-2">
        {reset && (
          <Button
            variant="link"
            size="xs"
            disabled={locked}
            aria-label={`Đặt lại ${label}`}
            onClick={() => {
              setTyped(null);
              reset();
            }}
          >
            Đặt lại
          </Button>
        )}
        <span className="flex items-center gap-2 rounded-md border bg-card py-1 pr-1 pl-1.5">
          <span
            className="relative size-7 shrink-0 rounded-md border has-focus-visible:ring-2 has-focus-visible:ring-ring"
            style={{ background: value }}
          >
            <input
              type="color"
              aria-label={`Chọn ${label.toLowerCase()} bằng bảng màu`}
              disabled={locked}
              className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              value={value.toLowerCase()}
              onChange={(e) => {
                setTyped(null);
                set(e.target.value);
              }}
            />
          </span>
          <Input
            id={id}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-error` : undefined}
            disabled={locked}
            spellCheck={false}
            maxLength={7}
            className="h-7 w-24 border-0 px-1 font-mono text-sm uppercase shadow-none focus-visible:ring-2"
            value={typed ?? value}
            onChange={(e) => {
              const v = e.target.value.trim();
              if (ColorSchema.safeParse(v).success) {
                setTyped(null);
                set(v);
              } else setTyped(v);
            }}
            onBlur={() => !invalid && setTyped(null)}
          />
        </span>
      </div>
      {invalid && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          Dùng dạng #rrggbb
        </p>
      )}
    </div>
  );
}

/** A colour row: the visible label names the hex field. */
function ColorField(props: ChipProps) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      {/* Centred on the 38px chip, also when the error line shows below it. */}
      <Label htmlFor={id} className="min-h-[38px]">
        {props.label}
      </Label>
      <ColorChip {...props} id={id} />
    </div>
  );
}

/** A colour row for a style token. */
function ColorRow({
  draft,
  update,
  locked,
  k,
  label,
}: ScreenProps & { k: ColorKey; label: string }) {
  return (
    <ColorField
      locked={locked}
      label={label}
      value={effectiveColors(draft)[k]}
      set={(v) =>
        update((d) => {
          d.style[k] = v;
        })
      }
      reset={
        draft.style[k]
          ? () =>
              update((d) => {
                delete d.style[k];
              })
          : undefined
      }
    />
  );
}

const defaultsHint = (draft: PageView) => (
  <p className="text-sm text-muted-foreground">
    Đặt lại = mặc định của chủ đề {STYLES[draft.styleId].name}.
  </p>
);

// ---------- Wallpaper ----------
export const WALLPAPER_LABELS: Record<WallpaperType, string> = {
  fill: "Màu",
  gradient: "Chuyển màu",
  blur: "Làm mờ",
  pattern: "Họa tiết",
  image: "Ảnh",
  video: "Video",
};
const PRESET_LABELS: Record<GradientPreset, string> = {
  "pink-lilac": "Hồng tím",
  orange: "Cam",
  "green-yellow": "Xanh vàng",
  lime: "Xanh chanh",
  "red-indigo": "Đỏ chàm",
  "violet-night": "Tím đêm",
  "dark-violet-glow": "Tím phát sáng",
  "sunset-sky": "Hoàng hôn",
  "red-green": "Đỏ xanh",
};
const PATTERN_LABELS: Record<PatternId, string> = {
  dots: "Chấm",
  grid: "Lưới",
  stripes: "Sọc",
  checks: "Ô vuông",
  zigzag: "Răng cưa",
};

/** A small picture of wallpaper `w` in the page's colours (option tiles and the Design row). */
export function WallpaperSwatch({
  draft,
  wallpaper: w,
  className,
}: {
  draft: PageView;
  wallpaper?: Wallpaper;
  className?: string;
}) {
  const theme = resolveStyle(draft);
  const Icon = w?.type === "image" ? ImageIcon : Clapperboard;
  return (
    <span
      aria-hidden
      className={cn(
        "grid place-items-center overflow-hidden text-muted-foreground",
        w?.type === "blur" && cn(SWATCH, "blur-[2px]"),
        (w?.type === "image" || w?.type === "video") && "bg-muted",
        className,
      )}
      style={
        w?.type === "blur" || w?.type === "image" || w?.type === "video"
          ? undefined
          : (wallpaperCss(w ?? { type: "fill" }, theme) ?? {
              background: theme.bg,
            })
      }
    >
      {(w?.type === "image" || w?.type === "video") && (
        <Icon className="size-4" />
      )}
    </span>
  );
}

export function WallpaperScreen(props: ScreenProps) {
  const { draft, update, locked } = props;
  const theme = resolveStyle(draft);
  const w: Wallpaper = draft.style.wallpaper ?? { type: "fill" };
  const premade = !!w.preset && !w.from && !w.to;
  const edit = (change: (w: Wallpaper) => void) =>
    update((d) => {
      const next = { ...(d.style.wallpaper ?? { type: "fill" as const }) };
      change(next);
      for (const k of Object.keys(next) as (keyof Wallpaper)[])
        if (next[k] === undefined || next[k] === false) delete next[k];
      // A plain fill is today's solid background: store nothing.
      if (next.type === "fill" && Object.keys(next).length === 1)
        delete d.style.wallpaper;
      else d.style.wallpaper = next;
    });
  const stop = (k: "from" | "to", label: string) => (
    <ColorField
      locked={locked}
      label={label}
      value={gradientStops(w, theme)[k === "from" ? 0 : 1]}
      set={(v) =>
        edit((n) => {
          // Pinning one stop keeps the other where it is drawn now.
          const [from, to] = gradientStops(n, theme);
          n.from ??= from;
          n.to ??= to;
          n[k] = v;
          delete n.preset;
        })
      }
    />
  );
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label id="theme-wallpaper-type">Kiểu hình nền</Label>
        <ToggleGroup
          type="single"
          aria-labelledby="theme-wallpaper-type"
          className={OPTION_GRID}
          value={w.type}
          disabled={locked}
          onValueChange={(value) =>
            value &&
            edit((n) => {
              n.type = value as WallpaperType;
            })
          }
        >
          {WALLPAPER_TYPES.map((t) => (
            <ToggleGroupItem key={t} value={t} className={CARD_OPTION}>
              <WallpaperSwatch
                draft={draft}
                wallpaper={t === w.type ? w : { type: t }}
                className="h-12 w-full rounded-md"
              />
              {WALLPAPER_LABELS[t]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {(w.type === "fill" || w.type === "pattern") && (
        <ColorRow {...props} k="bg" label="Màu nền" />
      )}
      {w.type === "gradient" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label id="theme-gradient-style">Kiểu chuyển màu</Label>
            <Segmented
              aria-labelledby="theme-gradient-style"
              options={[
                { value: "custom", label: "Tùy chỉnh" },
                { value: "premade", label: "Có sẵn" },
              ]}
              value={premade ? "premade" : "custom"}
              onValueChange={(value) =>
                edit((n) => {
                  if (value === "premade") {
                    delete n.from;
                    delete n.to;
                    n.preset ??= GRADIENT_PRESET_IDS[0];
                  } else {
                    const [from, to] = gradientStops(
                      { type: "gradient" },
                      theme,
                    );
                    n.from = from;
                    n.to = to;
                    delete n.preset;
                  }
                })
              }
            />
          </div>
          {premade ? (
            <ToggleGroup
              type="single"
              aria-label="Chuyển màu có sẵn"
              className="flex w-full flex-wrap justify-start gap-2"
              value={w.preset}
              disabled={locked}
              onValueChange={(value) =>
                value &&
                edit((n) => {
                  n.preset = value as GradientPreset;
                })
              }
            >
              {GRADIENT_PRESET_IDS.map((p) => (
                <ToggleGroupItem
                  key={p}
                  value={p}
                  aria-label={PRESET_LABELS[p]}
                  title={PRESET_LABELS[p]}
                  className="size-9 min-w-0 flex-none rounded-full! border p-0 data-[state=on]:ring-2 data-[state=on]:ring-primary data-[state=on]:ring-offset-2"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${GRADIENT_PRESETS[p].join(", ")})`,
                  }}
                />
              ))}
            </ToggleGroup>
          ) : (
            <>
              {stop("from", "Màu bắt đầu")}
              {stop("to", "Màu kết thúc")}
            </>
          )}
          <Field label="Chuyển động" htmlFor="theme-wallpaper-animate">
            <Switch
              id="theme-wallpaper-animate"
              checked={!!w.animate}
              disabled={locked}
              onCheckedChange={(on) =>
                edit((n) => {
                  n.animate = on;
                })
              }
            />
          </Field>
        </>
      )}
      {w.type === "pattern" && (
        <ToggleGroup
          type="single"
          aria-label="Họa tiết"
          className={OPTION_GRID}
          value={w.pattern ?? "dots"}
          disabled={locked}
          onValueChange={(value) =>
            value &&
            edit((n) => {
              n.pattern = value as PatternId;
            })
          }
        >
          {PATTERN_IDS.map((p) => (
            <ToggleGroupItem key={p} value={p} className={CARD_OPTION}>
              <WallpaperSwatch
                draft={draft}
                wallpaper={{ type: "pattern", pattern: p }}
                className="h-10 w-full rounded-md"
              />
              {PATTERN_LABELS[p]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {w.type === "blur" && (
        <p className="text-sm text-muted-foreground">
          {draft.profile.avatar
            ? "Ảnh đại diện được làm mờ phủ toàn trang."
            : "Thêm ảnh đại diện ở phần Hồ sơ để dùng kiểu này."}
        </p>
      )}
      {(w.type === "image" || w.type === "video") && (
        <ImageField
          id={`theme-wallpaper-${w.type}`}
          label={
            w.type === "image"
              ? "Ảnh nền"
              : "Video nền (MP4, WebM, tối đa 20 MB)"
          }
          video={w.type === "video"}
          value={w[w.type] ?? ""}
          onChange={(url) =>
            edit((n) => {
              n[w.type as "image" | "video"] = url || undefined;
            })
          }
        />
      )}
      <Field
        label="Hạt nhiễu"
        htmlFor="theme-wallpaper-noise"
        hint={
          <p
            id="theme-wallpaper-noise-hint"
            className="text-xs text-muted-foreground"
          >
            Thêm lớp hạt mịn
          </p>
        }
      >
        <Switch
          id="theme-wallpaper-noise"
          aria-describedby="theme-wallpaper-noise-hint"
          checked={!!w.noise}
          disabled={locked}
          onCheckedChange={(on) =>
            edit((n) => {
              n.noise = on;
            })
          }
        />
      </Field>
    </div>
  );
}

export function ColorsScreen(props: ScreenProps) {
  const { draft } = props;
  // "Màu đậm" only shows for styles that define it (Bento) or when the page already overrides it.
  const ink = STYLES[draft.styleId].ink || draft.style.ink;
  return (
    <div className="grid gap-4">
      {defaultsHint(draft)}
      <ColorRow {...props} k="bg" label="Nền" />
      <ColorRow {...props} k="accent" label="Nút" />
      <ColorRow {...props} k="buttonText" label="Chữ trên nút" />
      <ColorRow {...props} k="text" label="Chữ trang" />
      <ColorRow {...props} k="title" label="Tiêu đề" />
      {ink && <ColorRow {...props} k="ink" label="Màu đậm" />}
    </div>
  );
}

// ---------- Buttons ----------
type ButtonStyle = (typeof BUTTON_STYLES)[number];
type ButtonShadow = (typeof BUTTON_SHADOWS)[number];
export const BUTTON_STYLE_LABELS: Record<ButtonStyle, string> = {
  solid: "Đặc",
  glass: "Kính",
  outline: "Viền",
};
const SHADOW_LABELS: Record<ButtonShadow, string> = {
  none: "Không",
  soft: "Nhẹ",
  strong: "Đậm",
  hard: "Cứng",
};

/** Corner roundness steps, on the existing `button` + `radius` tokens. */
export const ROUNDNESS = {
  square: { label: "Vuông", radius: 0 },
  slight: { label: "Bo nhẹ", radius: 8 },
  round: { label: "Bo tròn", radius: 16 },
  pill: { label: "Viên thuốc", radius: undefined },
} as const;
export type Roundness = keyof typeof ROUNDNESS;
const STEPS = ["square", "slight", "round"] as const;

/** The step nearest to what the buttons draw now ("rounded" caps the radius at 16px, as BioPage does). */
export function roundnessOf(t: Pick<ResolvedStyle, "button" | "radius">) {
  if (t.button === "pill") return "pill";
  const r = Math.min(t.radius, 16);
  return STEPS.reduce((best, s) =>
    Math.abs(ROUNDNESS[s].radius - r) < Math.abs(ROUNDNESS[best].radius - r)
      ? s
      : best,
  );
}

/** Writes a roundness step; values equal to the style's own are removed instead of stored. */
export function setRoundness(draft: PageView, step: Roundness) {
  const base = STYLES[draft.styleId];
  const button = step === "pill" ? "pill" : "rounded";
  if (button === base.button) delete draft.style.button;
  else draft.style.button = button;
  const { radius } = ROUNDNESS[step];
  if (radius === undefined) return;
  if (radius === base.radius) delete draft.style.radius;
  else draft.style.radius = radius;
}

/** The shadow the renderer draws when the page sets none: bento's rows have the soft one. */
const shadowOf = (draft: PageView): ButtonShadow =>
  draft.style.buttonShadow ??
  (resolveStyle(draft).look === "bento" ? "soft" : "none");

// Fixed previews of the three styles (the screenshot's grey card with a white button).
const STYLE_PREVIEW: Record<ButtonStyle, string> = {
  solid: "bg-white",
  glass: "border border-white bg-white/50",
  outline: "border-2 border-white",
};
/** Picker tiles: 3 per row, wrapping in order, at half the panel width (never under 18rem so labels fit). */
const OPTION_GRID = "grid w-1/2 max-w-full min-w-72 grid-cols-3";

const CARD_OPTION =
  "h-auto flex-1 flex-col gap-2 rounded-lg! border bg-card p-1.5 pb-2.5 text-sm font-medium hover:bg-muted/50 data-[state=on]:ring-2 data-[state=on]:ring-primary";

export function ButtonsScreen(props: ScreenProps) {
  const { draft, update, locked } = props;
  const theme = resolveStyle(draft);
  const base = STYLES[draft.styleId];
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label id="theme-button-style">Kiểu nút</Label>
        <ToggleGroup
          type="single"
          aria-labelledby="theme-button-style"
          className={OPTION_GRID}
          value={theme.buttonStyle}
          disabled={locked}
          onValueChange={(value) =>
            value &&
            update((d) => {
              if (value === base.buttonStyle) delete d.style.buttonStyle;
              else d.style.buttonStyle = value as ButtonStyle;
            })
          }
        >
          {BUTTON_STYLES.map((b) => (
            <ToggleGroupItem key={b} value={b} className={CARD_OPTION}>
              <span
                aria-hidden
                className="grid h-14 w-full place-items-center rounded-md bg-neutral-300"
              >
                <span
                  className={cn("h-5 w-3/5 rounded-full", STYLE_PREVIEW[b])}
                />
              </span>
              {BUTTON_STYLE_LABELS[b]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <Field label="Bo góc">
        <ToggleGroup
          type="single"
          aria-label="Bo góc"
          value={roundnessOf(theme)}
          disabled={locked}
          onValueChange={(value) =>
            value && update((d) => setRoundness(d, value as Roundness))
          }
        >
          {(Object.keys(ROUNDNESS) as Roundness[]).map((r) => (
            <ToggleGroupItem
              key={r}
              value={r}
              aria-label={ROUNDNESS[r].label}
              title={ROUNDNESS[r].label}
              className="h-10 w-12 rounded-md! border data-[state=on]:ring-2 data-[state=on]:ring-primary"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 ml-1.5 size-4 border-t-2 border-l-2 border-current",
                  r === "slight" && "rounded-tl-[3px]",
                  r === "round" && "rounded-tl-md",
                  r === "pill" && "rounded-tl-full",
                )}
              />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label id="theme-button-shadow">Bóng nút</Label>
        <Segmented
          aria-labelledby="theme-button-shadow"
          options={BUTTON_SHADOWS.map((value) => ({
            value,
            label: SHADOW_LABELS[value],
          }))}
          value={shadowOf(draft)}
          onValueChange={(value) =>
            update((d) => {
              delete d.style.buttonShadow;
              if (value !== shadowOf(d)) d.style.buttonShadow = value;
            })
          }
        />
      </div>
      <ColorRow {...props} k="accent" label="Màu nút" />
      <ColorRow {...props} k="buttonText" label="Màu chữ trên nút" />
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

function FontSelect({
  id,
  value,
  locked,
  onChange,
}: {
  id: string;
  value: Font;
  locked: boolean;
  onChange: (font: Font) => void;
}) {
  return (
    <Select
      value={value}
      disabled={locked}
      onValueChange={(v) => onChange(v as Font)}
    >
      <SelectTrigger
        id={id}
        className="w-44"
        style={{ fontFamily: fontStack(value) }}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FONTS.map((f) => (
          <SelectItem key={f} value={f} style={{ fontFamily: fontStack(f) }}>
            {f}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Title font (own font switch + select) and title colour: the Text and Header screens both edit style.titleFont/title. */
function TitleStyleFields(props: ScreenProps) {
  const { draft, update, locked } = props;
  const theme = resolveStyle(draft);
  const altTitle = draft.style.titleFont !== undefined;
  return (
    <>
      <Field
        label="Phông chữ tiêu đề riêng"
        htmlFor="theme-alt-title"
        hint={
          <p
            id="theme-alt-title-hint"
            className="text-xs text-muted-foreground"
          >
            Mặc định giống phông chữ trang
          </p>
        }
      >
        <Switch
          id="theme-alt-title"
          aria-describedby="theme-alt-title-hint"
          checked={altTitle}
          disabled={locked}
          onCheckedChange={(on) =>
            update((d) => {
              if (on) d.style.titleFont = theme.font;
              else delete d.style.titleFont;
            })
          }
        />
      </Field>
      {altTitle && (
        <Field label="Phông chữ tiêu đề" htmlFor="theme-title-font">
          <FontSelect
            id="theme-title-font"
            value={theme.titleFont ?? theme.font}
            locked={locked}
            onChange={(f) =>
              update((d) => {
                d.style.titleFont = f;
              })
            }
          />
        </Field>
      )}
      <ColorRow {...props} k="title" label="Màu tiêu đề" />
    </>
  );
}

export function TextScreen(props: ScreenProps) {
  const { draft, update, locked } = props;
  const theme = resolveStyle(draft);
  const base = STYLES[draft.styleId];
  return (
    <div className="grid gap-4">
      <Field label="Phông chữ trang" htmlFor="theme-font">
        <FontSelect
          id="theme-font"
          value={theme.font}
          locked={locked}
          onChange={(font) =>
            update((d) => {
              if (font === base.font) delete d.style.font;
              else d.style.font = font;
            })
          }
        />
      </Field>
      <ColorRow {...props} k="text" label="Màu chữ trang" />
      <TitleStyleFields {...props} />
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
