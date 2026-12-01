/**
 * V2-53: any stored config → PageConfigV2 (data-model.md "v1 → v2 conversion"). Pure and deterministic:
 * the same input gives the same output, v1 block ids and order are kept, and unknown or over-limit
 * blocks survive as hidden `legacy` elements. Lossy on purpose: ranking fields (pinned/score/
 * publishedAt), `size`, extra loose keys and invalid theme values are dropped; text is cut to the
 * v2 limits, socials to 20; unsafe or over-long URLs become "". The first v2 save makes this
 * permanent; older page_versions rows keep the v1 original.
 */
import { safeUrl } from "@/lib/renderer/blocks";
import { templates } from "@/templates";
import { categoryProducts } from "@/templates/catalog";
import {
  ELEMENT_SCHEMAS,
  LEGACY_MAX,
  ConvertedV1Schema,
  PageConfigV2Schema,
  StyleOverridesSchema,
  STYLES,
  type PageConfigV2,
  type StyleId,
} from "./page-v2";
import {
  PageConfigSchema,
  REGIONS,
  layoutOf,
  rankOf,
  regionBlocks,
  sortBlocks,
  variantOf,
  type Block,
  type Site,
  type Template,
} from "./site";

/** v1 template → preset and style (ARCHITECTURE.md §11a.5). Anything else is Classic, as v1 renders it. */
const PRESETS: Record<string, { presetId: string; styleId: StyleId }> = {
  classic: { presetId: "classic", styleId: "light" },
  "video-first": { presetId: "video-led", styleId: "dark" },
  "shop-grid": { presetId: "shop-grid", styleId: "light" },
  bento: { presetId: "bento", styleId: "bento" },
};

/** Block types the v1 renderer draws (BlockView / BentoBlock). */
const DRAWN = new Set(["link", "card", "banner", "video", "shop", "subscribe"]);
const LAYOUT = { list: "list", "grid-2": "grid", carousel: "slide" } as const;

type Draft = PageConfigV2["elements"][number];

/** Validates a v2 config, or converts a v1 config (missing schemaVersion = 1). Throws a ZodError when invalid. */
export function toV2(config: unknown): PageConfigV2 {
  if ((config as { schemaVersion?: unknown } | null)?.schemaVersion === 2)
    return PageConfigV2Schema.parse(config);
  return fromV1(config);
}

/** What the shared renderer draws: a v2 config plus the page's public slug. */
export type PageView = PageConfigV2 & { slug: string };

/**
 * V2-55: the one read path for every render (public page, category pages, dashboard preview), so they all
 * show the same thing. v1 configs are converted on read. Throws a ZodError when invalid.
 */
export function pageViewFromConfig(config: unknown, slug: string): PageView {
  return { ...toV2(config), slug };
}

/**
 * The fields the catalog helpers (src/templates/catalog.ts) and the shared block components read.
 * shortcut: those helpers are typed for the v1 Site but only read slug, profile and catalog; widen their
 * parameter types when that file is next changed and drop this cast.
 */
export function catalogSite(page: PageView): Site {
  return {
    slug: page.slug,
    profile: page.profile,
    catalog: page.catalog,
  } as Site;
}

function fromV1(config: unknown): PageConfigV2 {
  // regionBlocks & co. take a Site; slug is never read by them.
  const site = { ...PageConfigSchema.parse(config), slug: "" } as Site;
  const tpl = templates[site.template] ?? templates.classic;
  const { presetId, styleId } = PRESETS[tpl.id];

  // Style: template values that differ from the style, then the page's non-empty theme values. Invalid → dropped.
  const style: Record<string, unknown> = {};
  const put = (k: string, v: unknown) => {
    const field =
      StyleOverridesSchema.shape[k as keyof typeof StyleOverridesSchema.shape];
    const value = k === "radius" && typeof v === "string" ? Number(v) : v;
    if (field?.safeParse(value).success) style[k] = value;
  };
  const base = STYLES[styleId] as Record<string, unknown>;
  for (const [k, v] of Object.entries({ ...tpl.themeDefaults, look: tpl.look }))
    if (v !== base[k]) put(k, v);
  for (const [k, v] of Object.entries(site.theme ?? {}))
    if (v !== "" && v != null) put(k, v);

  // Ids: v1 ids are kept; a second placement or a clash with a generated id gets -2, -3…
  const reserved = new Set(site.blocks.map((b) => b.id));
  const taken = new Set<string>();
  const claim = (id: string, own: boolean): string => {
    let out = id;
    for (let n = 2; taken.has(out) || (!own && reserved.has(out)); n++)
      out = `${id}-${n}`;
    // v2 ids are 1–100 characters; an empty or over-long v1 id gets a generated one (a legacy element keeps the original).
    if (!out || out.length > ID_MAX || /[\u0000-\u001F\u007F]/.test(out))
      return claim("el-block", false);
    taken.add(out);
    return out;
  };

  const elements: Draft[] = [
    {
      id: claim("el-profile", false),
      type: "profile",
      props: {},
      styles: {},
      visible: true,
    },
    {
      id: claim("el-socials", false),
      type: "social-links",
      props: {},
      styles: {},
      visible: true,
    },
  ];
  const byId = new Map(site.blocks.map((b) => [b.id, b]));
  const placed = new Set<string>();
  let heroShown = false;

  for (const name of REGIONS) {
    const spec = tpl.regions[name];
    // Same steps as regionBlocks, but hidden blocks keep their place instead of being filtered out.
    let entries = (layoutOf(site)[name]?.blocks ?? []).flatMap((id) => {
      const b = byId.get(id);
      return b ? [b] : [];
    });
    if (rankOf(site, tpl, name)) entries = sortBlocks(entries);
    const layout =
      name === "main" ? LAYOUT[variantOf(site, tpl, name)] : "stack";
    let count = 0;
    for (const b of entries) {
      const shown =
        !b.hidden &&
        (!spec.allow || spec.allow.includes(b.type)) &&
        (!spec.max || count < spec.max);
      if (!b.hidden && (!spec.allow || spec.allow.includes(b.type))) count++;
      const visible = shown && DRAWN.has(b.type);
      if (visible && name === "hero") heroShown = true;
      elements.push(
        toElement(
          b,
          claim(b.id, true),
          layout,
          visible,
          tpl.look === "bento" && name === "hero",
        ),
      );
      placed.add(b.id);
    }
    if (name === "main" && hasCategoryChips(site, tpl))
      elements.push({
        id: claim("el-catalog", false),
        type: "catalog",
        props: {},
        styles: {},
        visible: true,
      });
  }
  for (const b of site.blocks)
    if (!placed.has(b.id))
      elements.push(toElement(b, claim(b.id, true), "stack", false, false));

  const mode = tpl.desktop === "split" && !heroShown ? "center" : tpl.desktop;
  const { profile } = site;
  // v1 had no count limits: a converted page keeps all its elements and products until it's saved as v2.
  return ConvertedV1Schema.parse({
    schemaVersion: 2,
    presetId,
    styleId,
    style,
    desktop: { mode, columns: tpl.desktopColumns },
    profile: compact({
      // shortcut: v1 had no length caps; over-long profile text is cut to the v2 limits. Revisit if Staging has any.
      title: profile.title.slice(0, 300),
      subtitle: profile.subtitle?.slice(0, 300),
      about: profile.about?.slice(0, 2000),
      avatar: url(profile.avatar),
      cover: url(profile.cover),
      socials: profile.socials
        .slice(0, 20)
        .map((s) => ({ type: s.type.slice(0, 40), url: url(s.url) })),
    }),
    nav: site.nav,
    // shortcut: over-long v1 source fields are cut to the v2 limit (300); no renderer reads them.
    source: site.source && {
      platform: site.source.platform.slice(0, 300),
      pageId: site.source.pageId.slice(0, 300),
    },
    elements,
    catalog: site.catalog,
  });
}

/** v1 drew the category chips after main unless a shown shop block already groups products by category. */
function hasCategoryChips(site: Site, tpl: Template) {
  const categories = site.catalog?.categories ?? [];
  if (!categories.length) return false;
  const shop = REGIONS.some((n) =>
    regionBlocks(site, tpl, n).some((b) => b.type === "shop"),
  );
  const grouped =
    shop &&
    categories.some((category) => categoryProducts(site, { category }).length);
  return !grouped;
}

const ID_MAX = 100;

/**
 * v1 drew nothing for unsafe links, so they become empty instead of failing the page.
 * shortcut: a safe link over the v2 limit (2,048 characters) is dropped too; revisit if Staging has any.
 */
const url = (v: unknown) =>
  typeof v === "string" ? (safeUrl(v) && v.length <= 2048 ? v : "") : undefined;

/** shortcut: v1 text had no length caps; over-long text is cut to the v2 limits so the element still renders. */
const cut = (v: string | undefined, max = 300) => v?.slice(0, max);

function compact<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as T;
}

/** §11a.4 type mapping. Unknown types, and blocks that don't fit the v2 limits, become hidden `legacy` elements. */
function toElement(
  b: Block,
  id: string,
  layout: string,
  visible: boolean,
  featured: boolean,
): Draft {
  const label = b.text || b.title;
  const mapped = (():
    [keyof typeof ELEMENT_SCHEMAS, Record<string, unknown>] | null => {
    const card = {
      text: cut(label),
      subtext: cut(b.subtext, 2000),
      thumbnail: url(b.thumbnail),
      url: url(b.url),
    };
    switch (b.type) {
      case "link":
        return [
          "button",
          {
            text: cut(label),
            subtext: cut(b.subtext, 2000),
            url: url(b.url),
            featured: featured || undefined,
          },
        ];
      case "card":
        return ["card", { ...card, featured: featured || undefined }];
      case "banner":
        return ["banner", { ...card, featured: featured || undefined }];
      case "release":
        return ["card", card];
      case "video":
        return ["video", { title: cut(b.title), url: url(b.url) }];
      case "hero-video":
        return ["video", { title: cut(label), url: url(b.url) }];
      case "shop":
      case "products":
        return [
          "product-grid",
          {
            title: cut(b.title),
            viewAll: url(b.viewAll),
            navLabel: cut(b.navLabel),
          },
        ];
      case "subscribe":
        return [
          "subscribe",
          {
            title: cut(b.title),
            subtext: cut(b.subtext, 2000),
            text: cut(b.text),
            url: url(b.url),
            navLabel: cut(b.navLabel),
          },
        ];
      case "carousel":
      case "events":
        return [
          "carousel",
          {
            title: cut(b.title),
            items: b.items?.map((i) =>
              compact({
                id: cut(i.id),
                text: cut(i.text),
                thumbnail: url(i.thumbnail),
                url: url(i.url),
              }),
            ),
          },
        ];
      default:
        return null;
    }
  })();
  if (mapped) {
    const [type, props] = mapped;
    const parsed = ELEMENT_SCHEMAS[type].safeParse({
      id,
      type,
      props: compact(props),
      styles: { layout },
      visible,
    });
    if (parsed.success) return parsed.data;
  }
  const keep = JSON.stringify(b).length <= LEGACY_MAX;
  return {
    id,
    type: "legacy",
    props: keep
      ? { block: b }
      : // shortcut: id and type are cut so even an absurd v1 block fits the legacy size limit.
        {
          block: { id: b.id.slice(0, 1000), type: b.type.slice(0, 100) },
          truncated: true,
        },
    styles: {},
    visible: false,
  };
}
