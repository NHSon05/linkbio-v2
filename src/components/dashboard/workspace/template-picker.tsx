import { templates, templateIds } from "@/templates";
import { Button } from "@/components/ui/button";
import { BioPage } from "@/lib/renderer/BioPage";
import { pageViewFromConfig } from "@/lib/schemas/to-v2";
import { cn } from "@/lib/utils";
import { TEMPLATE_SAMPLES } from "./template-samples";

// Parsed once: each template's starter page, drawn by the same renderer as the public page.
const samples = Object.fromEntries(
  templateIds.map((id) => [id, pageViewFromConfig(TEMPLATE_SAMPLES[id], "mau")]),
);

const layouts = { center: "Một cột", split: "Chia đôi", grid: "Dạng lưới" };

/** Lưới chọn template dùng chung cho mọi người: tạo trang mới và tab thiết kế. */
export function TemplatePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div role="group" aria-label="Template" className="grid grid-cols-2 gap-2.5">
      {templateIds.map((id) => (
        <Button
          variant="ghost"
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "flex h-auto flex-col items-start gap-1 rounded-lg border-thick border-transparent bg-muted p-3 text-left text-sm font-medium",
            value === id && "border-olive bg-accent",
          )}
        >
          {/* A phone-width page shrunk to fit; inert so its links can't be focused or clicked. */}
          <span
            aria-hidden
            inert
            className="relative block h-56 w-full overflow-hidden rounded-md bg-background ring-1 ring-foreground/5"
          >
            <span className="absolute top-0 left-1/2 block w-[390px] origin-top -translate-x-1/2 scale-[.45] select-none">
              <BioPage site={samples[id]} />
            </span>
          </span>
          {templates[id].name}
          <small className="text-xs font-normal text-muted-foreground">
            {layouts[templates[id].desktop]}
          </small>
        </Button>
      ))}
    </div>
  );
}
