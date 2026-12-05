/**
 * Page config v2 (V2-53, ARCHITECTURE.md §11a, data-model.md "v2 builder config").
 * Flat ordered `elements[]`, a Style (visual tokens) and a fixed preset id. Not wired into the renderer yet.
 */
import { z } from "zod";
import { safeMailto, safeUrl } from "@/lib/renderer/blocks";
import { ProductDbSchema } from "./site";
import { UrlSchema } from "./url";

export { UrlSchema } from "./url";

export const SCHEMA_VERSION_V2 = 2;

// ---------- Primitive values (allowlisted, security.md §7) ----------
const HEX = /^#[0-9a-f]{6}$/i;
export const ColorSchema = z.string().regex(HEX, "Màu dùng dạng #rrggbb");
/** The Design panel's font list (FONTS in design.tsx). */
export const FONTS = [
  "Sora",
  "Manrope",
  "Inter",
  "DM Sans",
  "Be Vietnam Pro",
  "Poppins",
  "Plus Jakarta Sans",
] as const;
export type Font = (typeof FONTS)[number];
export const BUTTON_STYLES = ["solid", "glass", "outline"] as const;
export const BUTTON_SHADOWS = ["none", "soft", "strong", "hard"] as const;
export const RadiusSchema = z.number().int().min(0).max(40);
const line = z.string().max(300);
const multiline = z.string().max(2000);

// ---------- Styles ----------
export const STYLE_IDS = ["light", "dark", "bento", "sage"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

// ---------- Wallpaper ----------
export const WALLPAPER_TYPES = [
  "fill",
  "gradient",
  "blur",
  "pattern",
  "image",
  "video",
] as const;
export type WallpaperType = (typeof WALLPAPER_TYPES)[number];
/** Pre-made gradients: fixed colour stops keyed by id, so no user string reaches the CSS. */
export const GRADIENT_PRESETS = {
  "pink-lilac": ["#f9a8d4", "#c4b5fd"],
  orange: ["#fdba74", "#ea580c"],
  "green-yellow": ["#4ade80", "#fde047"],
  lime: ["#d9f99d", "#65a30d"],
  "red-indigo": ["#ef4444", "#4338ca"],
  "violet-night": ["#7c3aed", "#0f172a"],
  "dark-violet-glow": ["#1e1b4b", "#a21caf"],
  "sunset-sky": ["#fb7185", "#fbbf24", "#38bdf8"],
  "red-green": ["#dc2626", "#16a34a"],
} as const satisfies Record<string, readonly string[]>;
export type GradientPreset = keyof typeof GRADIENT_PRESETS;
export const GRADIENT_PRESET_IDS = Object.keys(GRADIENT_PRESETS) as [
  GradientPreset,
  ...GradientPreset[],
];
/** Simple CSS patterns, tinted from the page's bg and accent by the renderer. */
export const PATTERN_IDS = [
  "dots",
  "grid",
  "stripes",
  "checks",
  "zigzag",
] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

/** Page background beyond the solid `bg`. Missing or "fill" = the solid `bg`, as before. */
export const WallpaperSchema = z.strictObject({
  type: z.enum(WALLPAPER_TYPES),
  /** Pre-made gradient; used when type=gradient and no custom colours are set. */
  preset: z.enum(GRADIENT_PRESET_IDS).optional(),
  /** Custom gradient colours; a missing one falls back to bg (from) or accent (to). */
  from: ColorSchema.optional(),
  to: ColorSchema.optional(),
  pattern: z.enum(PATTERN_IDS).optional(),
  image: UrlSchema.optional(),
  video: UrlSchema.optional(),
  /** Slow gradient shift; only affects gradients, off under prefers-reduced-motion. */
  animate: z.boolean().optional(),
  /** Subtle grain over any wallpaper. */
  noise: z.boolean().optional(),
});
export type Wallpaper = z.infer<typeof WallpaperSchema>;

/** Page `style` overrides: v1 ThemeSchema token names plus `look`. */
export const StyleOverridesSchema = z.strictObject({
  bg: ColorSchema.optional(),
  accent: ColorSchema.optional(),
  ink: ColorSchema.optional(),
  font: z.enum(FONTS).optional(),
  radius: RadiusSchema.optional(),
  button: z.enum(["pill", "rounded"]).optional(),
  look: z.enum(["default", "cards", "bento"]).optional(),
  fontSize: z.enum(["sm", "md", "lg"]).optional(),
  spacing: z.enum(["compact", "normal", "relaxed"]).optional(),
  width: z.enum(["narrow", "normal", "wide"]).optional(),
  buttonStyle: z.enum(BUTTON_STYLES).optional(),
  buttonShadow: z.enum(BUTTON_SHADOWS).optional(),
  /** Button label colour. Missing = today's (#282828 on solid, the accent on outline, page text on glass). */
  buttonText: ColorSchema.optional(),
  /** Page body text. Missing = derived from the background's luminance, as before. */
  text: ColorSchema.optional(),
  /** h1/h2 colour. Missing = the page text colour. */
  title: ColorSchema.optional(),
  /** h1/h2 font. Missing = the page font. */
  titleFont: z.enum(FONTS).optional(),
  wallpaper: WallpaperSchema.optional(),
});
export type StyleOverrides = z.infer<typeof StyleOverridesSchema>;

type StyleTokens = Required<
  Pick<
    StyleOverrides,
    | "bg"
    | "accent"
    | "font"
    | "radius"
    | "button"
    | "look"
    | "buttonStyle"
    | "buttonShadow"
  >
> &
  Pick<StyleOverrides, "ink" | "text">;

export const STYLES: Record<StyleId, { name: string } & StyleTokens> = {
  light: {
    name: "Sáng",
    bg: "#F7F7F7",
    accent: "#CBD77E",
    font: "Sora",
    radius: 28,
    button: "pill",
    look: "cards",
    buttonStyle: "solid",
    buttonShadow: "none",
  },
  dark: {
    name: "Tối",
    bg: "#282828",
    accent: "#CBD77E",
    font: "Sora",
    radius: 24,
    button: "pill",
    look: "default",
    buttonStyle: "solid",
    buttonShadow: "none",
  },
  bento: {
    name: "Bento",
    bg: "#F3F4F6",
    accent: "#F26B1D",
    ink: "#0F3D4C",
    font: "Sora",
    radius: 22,
    button: "rounded",
    look: "bento",
    buttonStyle: "solid",
    // Bento's link rows carry the soft shadow; other looks' buttons have none.
    buttonShadow: "soft",
  },
  sage: {
    name: "Lá xanh",
    bg: "#CCD8C7",
    accent: "#FCFCF7",
    font: "Manrope",
    radius: 6,
    button: "rounded",
    look: "default",
    buttonStyle: "solid",
    buttonShadow: "none",
    text: "#202D23",
  },
};

export type ResolvedStyle = StyleTokens & StyleOverrides;

/** Style tokens of `styleId`, then the page's own `style` keys on top. */
export function resolveStyle(config: {
  styleId: StyleId;
  style?: StyleOverrides;
}): ResolvedStyle {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { name, ...tokens } = STYLES[config.styleId];
  const out: Record<string, unknown> = { ...tokens };
  for (const [k, v] of Object.entries(config.style ?? {}))
    if (v !== undefined) out[k] = v;
  return out as ResolvedStyle;
}

// ---------- Elements ----------
export const LAYOUTS = ["stack", "list", "grid", "slide"] as const;
/** The Design panel's "Thiết kế header" layouts. */
export const HEADER_LAYOUTS = ["classic", "hero", "burst", "cover"] as const;
export type HeaderLayout = (typeof HEADER_LAYOUTS)[number];

export function defaultHeaderLayout(styleId: StyleId): HeaderLayout {
  return styleId === "sage" ? "cover" : "classic";
}

/** Per-element styling: `layout` (missing = stack) and the element's own colours and radius. */
export const ElementStylesSchema = z.strictObject({
  layout: z.enum(LAYOUTS).optional(),
  bg: ColorSchema.optional(),
  accent: ColorSchema.optional(),
  radius: RadiusSchema.optional(),
});

// No control characters: the editor reserves them for internal drag ids (drop zones).
const ElementIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[^\u0000-\u001F\u007F]+$/, "Mã phần tử không hợp lệ");
/** Max elements on a page, collection children included. */
export const MAX_ELEMENTS = 100;

function element<T extends string, P extends z.core.$ZodLooseShape>(
  type: T,
  props: P,
) {
  return z.strictObject({
    id: ElementIdSchema,
    type: z.literal(type),
    props: z.strictObject(props).default({} as never),
    styles: ElementStylesSchema.default({}),
    visible: z.boolean().default(true),
  });
}

const CarouselItemSchema = z.strictObject({
  id: line.optional(),
  text: line.optional(),
  thumbnail: UrlSchema.optional(),
  url: UrlSchema.optional(),
});

export const ELEMENT_SCHEMAS = {
  /** Places the page-level `profile`. When unset, the header follows the page's style. */
  profile: element("profile", {
    headerLayout: z.enum(HEADER_LAYOUTS).optional(),
  }),
  /** Places `profile.socials`. */
  "social-links": element("social-links", {}),
  text: element("text", { text: multiline.optional() }),
  image: element("image", {
    src: UrlSchema.optional(),
    alt: line.optional(),
    url: UrlSchema.optional(),
  }),
  button: element("button", {
    text: line.optional(),
    /** Kept from v1 links; only the bento look draws it, as v1 did. */
    subtext: multiline.optional(),
    url: UrlSchema.optional(),
    featured: z.boolean().optional(),
  }),
  /** The renderer embeds YouTube/TikTok only (videoEmbed); other http(s) links show the placeholder. */
  video: element("video", {
    title: line.optional(),
    url: UrlSchema.optional(),
  }),
  banner: element("banner", {
    text: line.optional(),
    subtext: multiline.optional(),
    thumbnail: UrlSchema.optional(),
    url: UrlSchema.optional(),
    featured: z.boolean().optional(),
  }),
  carousel: element("carousel", {
    title: line.optional(),
    items: z.array(CarouselItemSchema).max(20).optional(),
  }),
  /** Catalog products, grouped by top-level category when categories exist. */
  "product-grid": element("product-grid", {
    title: line.optional(),
    viewAll: UrlSchema.optional(),
    navLabel: line.optional(),
  }),
  /** Category links, as compact buttons by default or image cards in a carousel. */
  catalog: element("catalog", {
    layout: z.enum(["chips", "carousel"]).optional(),
  }),
  divider: element("divider", {}),
  spacer: element("spacer", { size: z.enum(["sm", "md", "lg"]).optional() }),
  card: element("card", {
    text: line.optional(),
    subtext: multiline.optional(),
    thumbnail: UrlSchema.optional(),
    url: UrlSchema.optional(),
    featured: z.boolean().optional(),
  }),
  /** Opens the owner's own form; LinkBio stores no email. */
  subscribe: element("subscribe", {
    title: line.optional(),
    subtext: multiline.optional(),
    text: line.optional(),
    url: UrlSchema.optional(),
    navLabel: line.optional(),
  }),
} as const;

export type ElementType = keyof typeof ELEMENT_SCHEMAS;
/** The 14 library types, in library order. `legacy` is not one of them. */
export const ELEMENT_TYPES = Object.keys(ELEMENT_SCHEMAS) as ElementType[];

/** Max size of a kept v1 block (JSON characters). */
export const LEGACY_MAX = 16_384;

/**
 * A v1 block of a type v2 has no element for, kept as data so nothing is lost.
 * Always hidden; never rendered and never offered in the library.
 */
export const LegacyElementSchema = z.strictObject({
  id: ElementIdSchema,
  type: z.literal("legacy"),
  props: z.strictObject({
    block: z
      .record(z.string(), z.unknown())
      .refine((b) => JSON.stringify(b).length <= LEGACY_MAX, "Khối cũ quá lớn"),
    /** Set when the original block was over LEGACY_MAX and only its id and type were kept. */
    truncated: z.literal(true).optional(),
  }),
  styles: z.strictObject({}).default({}),
  visible: z.literal(false).default(false),
});

const E = ELEMENT_SCHEMAS;
/** Element types a collection may hold: not profile, social-links, legacy or another collection (one level only). */
const ChildElementSchema = z.discriminatedUnion("type", [
  E.text,
  E.image,
  E.button,
  E.video,
  E.banner,
  E.carousel,
  E["product-grid"],
  E.catalog,
  E.divider,
  E.spacer,
  E.card,
  E.subscribe,
]);
export type ChildElement = z.infer<typeof ChildElementSchema>;
export const CHILD_TYPES = ChildElementSchema.options.map(
  (o) => o.shape.type.value,
);

export const COLLECTION_LAYOUTS = [
  "list",
  "grid",
  "carousel",
  "showcase",
] as const;
/**
 * A titled group of elements drawn with one layout. Not in ELEMENT_SCHEMAS (the "+ Thêm" library):
 * "Thêm bộ sưu tập" adds it. Its children count towards MAX_ELEMENTS and share the page's id space.
 */
export const CollectionElementSchema = z.strictObject({
  id: ElementIdSchema,
  type: z.literal("collection"),
  props: z
    .strictObject({
      title: line.optional(),
      layout: z.enum(COLLECTION_LAYOUTS).default("list"),
    })
    .default({ layout: "list" }),
  styles: ElementStylesSchema.default({}),
  visible: z.boolean().default(true),
  children: z.array(ChildElementSchema).max(MAX_ELEMENTS).default([]),
});

export const ElementSchema = z.discriminatedUnion("type", [
  E.profile,
  E["social-links"],
  ...ChildElementSchema.options,
  CollectionElementSchema,
  LegacyElementSchema,
]);
export type Element = z.infer<typeof ElementSchema>;

// ---------- Page ----------
const SINGLE_TYPES = ["profile", "social-links", "catalog"] as const;

export const DesktopSchema = z.strictObject({
  mode: z.enum(["center", "split", "grid"]),
  columns: z.number().int().min(1).max(3),
});

export const ProfileV2Schema = z.strictObject({
  title: line,
  subtitle: line.optional(),
  about: multiline.optional(),
  avatar: UrlSchema.optional(),
  cover: UrlSchema.optional(),
  socials: z
    .array(
      z
        .strictObject({ type: z.string().max(40), url: z.string().max(2048) })
        // mailto: only for the email entry (safeMailto: one plain address, no headers); else UrlSchema's rule.
        .refine(
          (s) =>
            s.url === "" ||
            safeUrl(s.url) !== undefined ||
            (s.type === "email" && safeMailto(s.url) !== undefined),
          { path: ["url"], message: "Chỉ dùng liên kết http(s)" },
        ),
    )
    .max(20)
    .default([]),
});

const PageBaseSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION_V2),
  /** Key of the page's linktree.templates row; never changes (D4). Presets live in the database. */
  presetId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  styleId: z.enum(STYLE_IDS),
  style: StyleOverridesSchema.default({}),
  desktop: DesktopSchema.default({ mode: "center", columns: 2 }),
  profile: ProfileV2Schema,
  nav: z.boolean().optional(),
  source: z.strictObject({ platform: line, pageId: line }).optional(),
  elements: z.array(ElementSchema).default([]),
  catalog: ProductDbSchema.optional(),
});

/** Every element on the page, collection children right after their collection. */
export const flatElements = (elements: Element[]): Element[] =>
  elements.flatMap((el): Element[] =>
    el.type === "collection" ? [el, ...el.children] : [el],
  );

function uniqueElements(
  config: z.infer<typeof PageBaseSchema>,
  ctx: z.RefinementCtx,
) {
  const ids = new Set<string>();
  const check = (id: string, path: (string | number)[]) => {
    if (ids.has(id))
      ctx.addIssue({ code: "custom", path, message: "Mã phần tử bị trùng" });
    ids.add(id);
  };
  config.elements.forEach((el, i) => {
    check(el.id, ["elements", i, "id"]);
    if (el.type === "collection")
      el.children.forEach((child, j) =>
        check(child.id, ["elements", i, "children", j, "id"]),
      );
  });
  const all = flatElements(config.elements);
  for (const type of SINGLE_TYPES)
    if (all.filter((el) => el.type === type).length > 1)
      ctx.addIssue({
        code: "custom",
        path: ["elements"],
        message: `Chỉ được có 1 phần tử ${type}`,
      });
}

/** A stored or saved v2 config, with the v2 count limits (100 elements, 500 products). */
export const PageConfigV2Schema = PageBaseSchema.extend({
  elements: z
    .array(ElementSchema)
    .default([])
    .refine(
      (els) => flatElements(els).length <= MAX_ELEMENTS,
      `Tối đa ${MAX_ELEMENTS} phần tử`,
    ),
  catalog: ProductDbSchema.refine(
    (db) => db.products.length <= 500,
    "Tối đa 500 sản phẩm",
  ).optional(),
}).superRefine(uniqueElements);

/**
 * A config converted from v1 on read. Same shapes, without the count limits v1 never had, so a page v1
 * rendered keeps rendering. The limits apply when the page is next saved as v2 (PageConfigV2Schema).
 */
export const ConvertedV1Schema = PageBaseSchema.superRefine(uniqueElements);
export type PageConfigV2 = z.infer<typeof PageConfigV2Schema>;
