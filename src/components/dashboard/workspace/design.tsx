import {
  FONTS,
  HEADER_LAYOUTS,
  STYLES,
  resolveStyle,
} from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/dashboard/panel";
import { Segmented } from "@/components/dashboard/segmented";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { UpdateDraft } from "./products";

const NONE = "__none";
// V2-06: the middle option is the template default, stored as "no value".
const SCALES = [
  {
    key: "fontSize",
    label: "Cỡ chữ",
    options: [
      { value: "sm", label: "Nhỏ" },
      { value: "md", label: "Vừa" },
      { value: "lg", label: "Lớn" },
    ],
  },
  {
    key: "spacing",
    label: "Khoảng cách",
    options: [
      { value: "compact", label: "Gọn" },
      { value: "normal", label: "Vừa" },
      { value: "relaxed", label: "Thoáng" },
    ],
  },
  {
    key: "width",
    label: "Độ rộng nội dung",
    options: [
      { value: "narrow", label: "Hẹp" },
      { value: "normal", label: "Vừa" },
      { value: "wide", label: "Rộng" },
    ],
  },
] as const;
// "ink" only shows for styles that define it (Bento) or when the page already overrides it.
const COLOR_LABELS = { bg: "Nền", accent: "Màu nhấn", ink: "Màu đậm" } as const;

type HeaderLayout = (typeof HEADER_LAYOUTS)[number];
const LAYOUT_LABELS: Record<HeaderLayout, string> = {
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

function LayoutThumb({ layout }: { layout: HeaderLayout }) {
  if (layout === "hero")
    return (
      <span className={cn("h-12 w-16 rounded-md mask-b-from-40%", SWATCH)} />
    );
  return (
    <span
      className={cn("size-12", SWATCH, layout === "classic" && "rounded-full")}
      style={layout === "burst" ? { clipPath: BURST_THUMB } : undefined}
    />
  );
}

/** V2-57: the page's theme controls, written to the v2 `style` overrides. The preset is fixed after creation (D4). */
export function Design({
  draft,
  update,
  locked,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
}) {
  const base = STYLES[draft.styleId];
  const theme = resolveStyle(draft);
  const style = draft.style;
  const radius = (v: string) =>
    Math.min(40, Math.max(0, Math.round(Number(v) || 0)));

  const profileEl = draft.elements.find((e) => e.type === "profile");
  const headerLayout =
    (profileEl?.type === "profile" && profileEl.props.headerLayout) ||
    "classic";

  return (
    <>
      <Panel
        title="Thiết kế header"
        hint={
          profileEl
            ? undefined
            : "Trang chưa có phần Hồ sơ nên luôn dùng bố cục Classic."
        }
      >
        <Tabs defaultValue="layout">
          <TabsList className="w-full">
            <TabsTrigger value="layout">Bố cục</TabsTrigger>
            <TabsTrigger value="font">Phông chữ</TabsTrigger>
          </TabsList>
          <TabsContent value="layout">
            <ToggleGroup
              type="single"
              aria-label="Bố cục header"
              className="w-full"
              value={headerLayout}
              disabled={locked || !profileEl}
              onValueChange={(value) =>
                value &&
                update((d) => void setHeaderLayout(d, value as HeaderLayout))
              }
            >
              {HEADER_LAYOUTS.map((l) => (
                <ToggleGroupItem key={l} value={l} className={OPTION}>
                  <LayoutThumb layout={l} />
                  {LAYOUT_LABELS[l]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </TabsContent>
          <TabsContent value="font">
            <ToggleGroup
              type="single"
              aria-label="Phông chữ"
              className="grid w-full grid-cols-3"
              value={style.font ?? NONE}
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
                    style={{
                      fontFamily: `"${f === NONE ? base.font : f}", var(--font-sora), system-ui, sans-serif`,
                    }}
                  >
                    Aa
                  </span>
                  <span className="text-xs">
                    {f === NONE ? `Mặc định (${base.font})` : f}
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </TabsContent>
        </Tabs>
      </Panel>
      <Panel
        title="Giao diện"
        hint={`Để trống = mặc định của kiểu ${base.name}.`}
      >
        <div className="grid grid-cols-2 gap-3">
          {(base.ink || style.ink
            ? (["bg", "accent", "ink"] as const)
            : (["bg", "accent"] as const)
          ).map((k) => (
            <div key={k} className="grid gap-1.5">
              <Label htmlFor={`theme-${k}`}>{COLOR_LABELS[k]}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`theme-${k}`}
                  type="color"
                  className="w-16 rounded-full p-1"
                  value={theme[k] ?? "#282828"}
                  onChange={(e) =>
                    update((d) => {
                      d.style[k] = e.target.value;
                    })
                  }
                />
                {style[k] && (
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
          ))}
          <div className="grid gap-1.5">
            <Label htmlFor="theme-radius">Bo góc (px)</Label>
            <Input
              id="theme-radius"
              type="number"
              min={0}
              max={40}
              value={style.radius ?? ""}
              placeholder={String(base.radius)}
              onChange={(e) =>
                update((d) => {
                  if (e.target.value === "") delete d.style.radius;
                  else d.style.radius = radius(e.target.value);
                })
              }
            />
          </div>
          {SCALES.map(({ key, label, options }) => (
            <div key={key} className="col-span-2 grid gap-1.5">
              <Label id={`theme-${key}`}>{label}</Label>
              <Segmented
                aria-labelledby={`theme-${key}`}
                className="w-fit"
                options={[...options]}
                value={style[key] ?? options[1].value}
                onValueChange={(value) =>
                  update((d) => {
                    if (value === options[1].value) delete d.style[key];
                    else (d.style as Record<string, string>)[key] = value;
                  })
                }
              />
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
