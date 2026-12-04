"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { BioPage } from "@/lib/renderer/BioPage";
import type { LinktreePreset } from "@/lib/pages";
import { cn } from "@/lib/utils";

/** Every preview is laid out as a 360 × 640 (9:16) phone screen, then scaled to its frame's width. */
const SCREEN = { width: 360, height: 640 };

/** The real template at phone size, top-aligned and scaled down so every card shows the same 9:16 view. */
function PortraitPreview({ site }: { site: LinktreePreset["preview"] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number>();

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / SCREEN.width),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={frame}
      aria-hidden
      inert
      className="relative aspect-[9/16] w-full overflow-hidden rounded-md bg-background ring-1 ring-foreground/5"
    >
      {scale !== undefined && (
        <div
          className="absolute top-0 left-0 origin-top-left overflow-hidden select-none"
          style={{ ...SCREEN, transform: `scale(${scale})` }}
        >
          <BioPage site={site} />
        </div>
      )}
    </div>
  );
}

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
      className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
    >
      {options.map(({ key, name, preview }) => {
        const selected = value === key;
        return (
          <div
            key={key}
            className={cn(
              "relative grid min-w-0 content-start gap-2 rounded-lg border-heavy border-transparent bg-muted p-2 transition-colors has-[button:hover:enabled]:bg-accent/60 sm:p-2.5",
              selected && "border-olive bg-accent",
            )}
          >
            <PortraitPreview site={preview} />
            <span className="truncate px-0.5 text-sm font-medium">{name}</span>
            {selected && (
              <span
                aria-hidden
                className="absolute top-3.5 right-3.5 grid size-6 place-items-center rounded-full bg-olive text-ink shadow-soft"
              >
                <Check className="size-4" strokeWidth={3} />
              </span>
            )}
            <button
              type="button"
              aria-label={name}
              aria-pressed={selected}
              autoFocus={selected}
              disabled={disabled}
              onClick={() => onChange(key)}
              className="absolute -inset-0.5 cursor-pointer rounded-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default"
            />
          </div>
        );
      })}
    </div>
  );
}
