import { templates, templateIds } from "@/templates";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const layouts = { center: "Một cột", split: "Chia đôi", grid: "Dạng lưới" };

/**
 * The presets linktree_create_page() accepts: the four v1 templates (manifests in src/templates) and the
 * v2-only "blank" preset (profile and social links only), all seeded in linktree.templates.
 */
const options = [
  ...templateIds.map((id) => ({
    id,
    name: templates[id].name,
    desktop: templates[id].desktop,
  })),
  { id: "blank", name: "Trang trống", desktop: "center" as const },
];

/** Lưới chọn mẫu khi tạo Linktree mới. */
export function TemplatePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div role="group" aria-label="Template" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {options.map(({ id, name, desktop }) => (
        <Button
          variant="ghost"
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "flex h-auto flex-col items-start gap-1 rounded-[22px] border-thick border-transparent bg-muted p-3 text-left text-sm font-semibold",
            value === id && "border-olive bg-accent",
          )}
        >
          <span className="template-sample" data-layout={desktop} aria-hidden>
            <i />
            <span>
              <b />
              <b />
              <b />
              <b />
            </span>
          </span>
          {name}
          <small className="text-2xs leading-snug font-normal text-muted-foreground">{layouts[desktop]}</small>
        </Button>
      ))}
    </div>
  );
}
