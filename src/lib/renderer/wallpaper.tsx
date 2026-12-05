/* eslint-disable @next/next/no-img-element -- user images come from many hosts; next/image needs each host configured. */
import type { CSSProperties } from "react";
import {
  GRADIENT_PRESETS,
  type PatternId,
  type Wallpaper,
} from "@/lib/schemas/page-v2";
import { cn } from "@/lib/utils";
import { safeUrl } from "./blocks";

type Colors = { bg: string; accent: string };

/** Pattern layers keyed by id; `t` is the accent tint (a #rrggbb from ColorSchema inside color-mix). */
const PATTERN_CSS: Record<PatternId, (t: string) => CSSProperties> = {
  dots: (t) => ({
    backgroundImage: `radial-gradient(${t} 2px, transparent 2.5px)`,
    backgroundSize: "18px 18px",
  }),
  grid: (t) => ({
    backgroundImage: `linear-gradient(${t} 1px, transparent 1px), linear-gradient(90deg, ${t} 1px, transparent 1px)`,
    backgroundSize: "24px 24px",
  }),
  stripes: (t) => ({
    backgroundImage: `repeating-linear-gradient(45deg, ${t} 0 6px, transparent 6px 18px)`,
  }),
  checks: (t) => ({
    backgroundImage: `repeating-conic-gradient(${t} 0 25%, transparent 0 50%)`,
    backgroundSize: "32px 32px",
  }),
  zigzag: (t) => ({
    backgroundImage: [135, 225, 315, 45]
      .map((deg) => `linear-gradient(${deg}deg, ${t} 25%, transparent 25%)`)
      .join(", "),
    backgroundPosition: "-12px 0, -12px 0, 0 0, 0 0",
    backgroundSize: "24px 24px",
  }),
};

/** Custom from→to when either is set (missing ones fall back to bg/accent), else the preset, else bg→accent. */
export function gradientStops(w: Wallpaper, c: Colors): readonly string[] {
  if (!w.from && !w.to && w.preset) return GRADIENT_PRESETS[w.preset];
  return [w.from ?? c.bg, w.to ?? c.accent];
}

/** The CSS background of a gradient or pattern wallpaper; undefined for the other types. */
export function wallpaperCss(
  w: Wallpaper,
  c: Colors,
): CSSProperties | undefined {
  if (w.type === "gradient")
    return {
      backgroundImage: `linear-gradient(135deg, ${gradientStops(w, c).join(", ")})`,
      ...(w.animate && { backgroundSize: "200% 200%" }),
    };
  if (w.type === "pattern")
    return {
      backgroundColor: c.bg,
      ...PATTERN_CSS[w.pattern ?? "dots"](
        `color-mix(in srgb, ${c.accent} 45%, transparent)`,
      ),
    };
}

const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/**
 * The page background layers, absolute behind the content: the page root is `relative isolate`, so this works
 * inside the scaled editor frames too (position: fixed would escape a transformed container).
 * shortcut: image/video cover the whole page height rather than staying fixed to the viewport while scrolling.
 */
export function WallpaperLayer({
  wallpaper: w,
  colors,
  avatar,
}: {
  wallpaper?: Wallpaper;
  colors: Colors;
  avatar?: string;
}) {
  if (!w) return null;
  const css = wallpaperCss(w, colors);
  const blur = w.type === "blur" ? safeUrl(avatar) : undefined;
  const image = w.type === "image" ? safeUrl(w.image) : undefined;
  const video = w.type === "video" ? safeUrl(w.video) : undefined;
  if (!css && !blur && !image && !video && !w.noise) return null;
  return (
    <div
      aria-hidden
      data-wallpaper={w.type}
      style={css}
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 overflow-hidden",
        w.type === "gradient" &&
          w.animate &&
          "motion-safe:animate-[bio-wallpaper_15s_ease_infinite]",
      )}
    >
      {(blur ?? image) && (
        <img
          alt=""
          src={blur ?? image}
          decoding="async"
          className={cn("size-full object-cover", blur && "scale-125 blur-3xl")}
        />
      )}
      {video && (
        <video
          aria-hidden
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          src={video}
          className="size-full object-cover"
        />
      )}
      {w.noise && (
        <div
          data-noise
          className="absolute inset-0 opacity-25 mix-blend-overlay"
          style={{ backgroundImage: NOISE }}
        />
      )}
    </div>
  );
}
