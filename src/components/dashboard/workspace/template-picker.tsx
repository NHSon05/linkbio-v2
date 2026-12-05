"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { BioPage } from "@/lib/renderer/BioPage";
import type { LinktreePreset } from "@/lib/pages";
import { cn } from "@/lib/utils";

/** Phone width the sample is laid out at before it is scaled to the card. */
const PHONE_WIDTH = 390;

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
      className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
    >
      {options.map(({ key, name, preview }) => {
        const selected = value === key;
        return (
          <div
            key={key}
            className={cn(
              "relative grid min-w-0 gap-2 rounded-xl border-2 border-transparent bg-muted p-2 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-popover",
              selected ? "border-brand bg-accent" : "hover:border-border",
            )}
          >
            <Thumbnail>
              <BioPage site={preview} preview />
            </Thumbnail>
            <span className="truncate px-1 pb-0.5 text-sm font-medium">
              {name}
            </span>
            {selected && (
              <span className="absolute top-3.5 right-3.5 grid size-6 place-items-center rounded-full bg-brand text-white shadow-sm">
                <Check className="size-4" aria-hidden />
              </span>
            )}
            <button
              type="button"
              aria-label={name}
              aria-pressed={selected}
              autoFocus={selected}
              disabled={disabled}
              onClick={() => onChange(key)}
              className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-none disabled:cursor-default"
            />
          </div>
        );
      })}
    </div>
  );
}

/** 9:16 phone frame: lays the page out at phone width, top-aligned, scaled to the card width. A className with
 * another aspect ratio crops it from the top (theme cards). */
export function Thumbnail({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / PHONE_WIDTH),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={box}
      aria-hidden
      inert
      className={cn(
        "relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-background ring-1 ring-foreground/5",
        className,
      )}
    >
      <div
        className={cn(
          "absolute top-0 left-0 origin-top-left select-none",
          !scale && "invisible",
        )}
        style={{
          width: PHONE_WIDTH,
          height: (PHONE_WIDTH * 16) / 9,
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
