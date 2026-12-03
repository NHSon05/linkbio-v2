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
} from "@/lib/schemas/page-v2";
import { luminance } from "@/lib/schemas/site";
import type { PageView } from "@/lib/schemas/to-v2";
import { SAGE_COVER, fontStack } from "@/lib/renderer/BioPage";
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
              {id === "sage" ? (
                <span
                  aria-hidden
                  className="grid h-24 justify-items-center overflow-hidden rounded-md border p-2"
                  style={{ backgroundColor: s.bg }}
                >
                  <span
                    className="h-9 w-full rounded-md rounded-tr-2xl rounded-bl-2xl bg-cover bg-center"
                    style={{ backgroundImage: `url(${SAGE_COVER})` }}
                  />
                  <span className="-mt-2 size-5 rounded-full bg-white ring-2 ring-white/40" />
                  <span className="mt-1 h-2 w-3/4 rounded-xs bg-white" />
                  <span className="h-2 w-3/4 rounded-xs bg-white" />
                </span>
              ) : (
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
              )}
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
        className="grid w-full grid-cols-2"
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

/** Swatch (opens the native colour picker) + editable #rrggbb field + "Đặt lại" to clear the override. */
function ColorChip({
  draft,
  update,
  locked,
  k,
  label,
  id,
}: ScreenProps & { k: ColorKey; label: string; id: string }) {
  const value = effectiveColors(draft)[k];
  // The text being typed while it is not a valid colour yet; null = show the current value.
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && !ColorSchema.safeParse(typed).success;
  const set = (v: string) =>
    update((d) => {
      d.style[k] = v.toLowerCase();
    });
  return (
    <div className="grid justify-items-end gap-1">
      <div className="flex items-center gap-2">
        {draft.style[k] && (
          <Button
            variant="link"
            size="xs"
            disabled={locked}
            aria-label={`Đặt lại ${label}`}
            onClick={() => {
              setTyped(null);
              update((d) => {
                delete d.style[k];
              });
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
function ColorRow(props: ScreenProps & { k: ColorKey; label: string }) {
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

const defaultsHint = (draft: PageView) => (
  <p className="text-sm text-muted-foreground">
    Đặt lại = mặc định của chủ đề {STYLES[draft.styleId].name}.
  </p>
);

export function WallpaperScreen(props: ScreenProps) {
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">Màu nền phủ toàn trang.</p>
      <ColorRow {...props} k="bg" label="Màu nền" />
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
          className="w-full"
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

export function TextScreen(props: ScreenProps) {
  const { draft, update, locked } = props;
  const theme = resolveStyle(draft);
  const base = STYLES[draft.styleId];
  const altTitle = draft.style.titleFont !== undefined;
  const fontSelect = (
    id: string,
    value: Font,
    onChange: (font: Font) => void,
  ) => (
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
  return (
    <div className="grid gap-4">
      <Field label="Phông chữ trang" htmlFor="theme-font">
        {fontSelect("theme-font", theme.font, (font) =>
          update((d) => {
            if (font === base.font) delete d.style.font;
            else d.style.font = font;
          }),
        )}
      </Field>
      <ColorRow {...props} k="text" label="Màu chữ trang" />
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
          {fontSelect("theme-title-font", theme.titleFont ?? theme.font, (f) =>
            update((d) => {
              d.style.titleFont = f;
            }),
          )}
        </Field>
      )}
      <ColorRow {...props} k="title" label="Màu tiêu đề" />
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
