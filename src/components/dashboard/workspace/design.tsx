import { FONTS, STYLES, resolveStyle } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/dashboard/panel";
import { Segmented } from "@/components/dashboard/segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

/** V2-57: the page's theme controls, written to the v2 `style` overrides. The preset is fixed after creation (D4). */
export function Design({ draft, update, locked }: { draft: PageView; update: UpdateDraft; locked: boolean }) {
  const base = STYLES[draft.styleId];
  const theme = resolveStyle(draft);
  const style = draft.style;
  const radius = (v: string) => Math.min(40, Math.max(0, Math.round(Number(v) || 0)));

  return (
    <>
      <Panel title="Giao diện" hint={`Để trống = mặc định của kiểu ${base.name}.`}>
        <div className="grid grid-cols-2 gap-3">
          {(base.ink || style.ink ? (["bg", "accent", "ink"] as const) : (["bg", "accent"] as const)).map((k) => (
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
            <Label>Phông chữ</Label>
            <Select
              value={style.font ?? NONE}
              disabled={locked}
              onValueChange={(value) =>
                update((d) => {
                  if (value === NONE) delete d.style.font;
                  else d.style.font = value as (typeof FONTS)[number];
                })
              }
            >
              <SelectTrigger aria-label="Font" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Mặc định ({base.font})</SelectItem>
                {FONTS.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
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
