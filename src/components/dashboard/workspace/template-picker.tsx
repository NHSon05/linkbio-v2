import { BioPage } from "@/lib/renderer/BioPage";
import type { LinktreePreset } from "@/lib/pages";
import { cn } from "@/lib/utils";

/** A button overlays each inert preview so the sample's links remain independent of the control. */
export function TemplatePicker({
  options,
  value,
  onChange,
  disabled,
}: {
  options: LinktreePreset[];
  value: string | undefined;
  onChange: (key: string) => void;
  disabled: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Mẫu Linktree"
      className="grid gap-3 sm:grid-cols-2"
    >
      {options.map(({ key, name, preview }) => (
        <div
          key={key}
          className={cn(
            "relative grid min-w-0 gap-2 rounded-lg border-thick border-transparent bg-muted p-3",
            value === key && "border-olive bg-accent",
          )}
        >
          <div
            aria-hidden
            inert
            className="relative h-56 overflow-hidden rounded-md bg-background ring-1 ring-foreground/5"
          >
            <div className="absolute top-0 left-1/2 w-[390px] origin-top -translate-x-1/2 scale-[.45] select-none">
              <BioPage site={preview} />
            </div>
          </div>
          <span className="text-sm font-medium">{name}</span>
          <button
            type="button"
            aria-label={name}
            aria-pressed={value === key}
            autoFocus={value === key}
            disabled={disabled}
            onClick={() => onChange(key)}
            className="absolute inset-0 cursor-pointer rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default"
          />
        </div>
      ))}
    </div>
  );
}
