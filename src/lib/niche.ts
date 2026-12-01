// Niche badges for social pages, ported from EOS-SOFT's lib/social-page/niche-config.ts (client-side pieces only).
// The niche list lives in Eosoft's public.social_page_niches; linktree_all_linktrees() and
// linktree_my_social_pages() return each row's niche value, its display label and its palette key.
// The Tailwind classes below must stay literal so Tailwind's source scan generates them.

import {
  CircleUserRound,
  Dumbbell,
  Globe,
  HelpCircle,
  Home,
  PawPrint,
  Shirt,
  Siren,
  Tag,
  TrafficCone,
  type LucideIcon,
} from "lucide-react";

export const UNKNOWN_NICHE = "Unknown";

/** social_page_niches.color stores a palette key; the classes stay client-side (same as EOS-SOFT). */
export const NICHE_COLOR_CLASSES: Record<string, string> = {
  emerald:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  violet:
    "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400",
  red: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  cyan: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400",
  pink: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400",
  orange:
    "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  indigo:
    "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400",
  amber: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  teal: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400",
  lime: "bg-lime-100 text-lime-700 dark:bg-lime-900/30 dark:text-lime-400",
  fuchsia:
    "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/30 dark:text-fuchsia-400",
  stone: "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400",
};

/** Icons for the original niches, keyed by immutable value; other niches get a tag icon. */
const NICHE_ICONS: Record<string, LucideIcon> = {
  Home,
  Fitness: Dumbbell,
  Crime: Siren,
  Pet: PawPrint,
  Beauty: CircleUserRound,
  Traffic: TrafficCone,
  "AI Fashion": Shirt,
  General: Globe,
  [UNKNOWN_NICHE]: HelpCircle,
};

export function nicheColorClass(color: string | null | undefined): string {
  return (
    (color &&
      Object.hasOwn(NICHE_COLOR_CLASSES, color) &&
      NICHE_COLOR_CLASSES[color]) ||
    NICHE_COLOR_CLASSES.stone
  );
}

export function nicheIcon(value: string): LucideIcon {
  return (Object.hasOwn(NICHE_ICONS, value) && NICHE_ICONS[value]) || Tag;
}

/** A stored niche (null, empty or not a string = Unknown) as one canonical key for filtering. */
export function normalizeNiche(niche: unknown): string {
  return typeof niche === "string" && niche.trim()
    ? niche.trim()
    : UNKNOWN_NICHE;
}

/** The niche fields of a picker row. */
export type NicheFields = {
  niche: string;
  niche_label: string | null;
  niche_color: string | null;
};

/** Parses the niche fields of an RPC row defensively; an older database without them reads as Unknown. */
export function parseNiche(row: Record<string, unknown>): NicheFields {
  const text = (v: unknown) =>
    typeof v === "string" && v.trim() ? v.trim() : null;
  return {
    niche: normalizeNiche(row.niche),
    niche_label: text(row.niche_label),
    niche_color: text(row.niche_color),
  };
}

export type NicheStyle = {
  value: string;
  label: string;
  className: string;
  icon: LucideIcon;
};

/** Badge style for a row: label = niche_label ?? niche, the palette key's classes or stone. */
export function resolveNiche(row: Partial<NicheFields>): NicheStyle {
  const value = normalizeNiche(row.niche);
  return {
    value,
    label: row.niche_label?.trim() || value,
    className: nicheColorClass(row.niche_color),
    icon: nicheIcon(value),
  };
}
