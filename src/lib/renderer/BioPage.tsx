/* eslint-disable @next/next/no-img-element -- user images come from many hosts; next/image needs each host configured. */
import { Fragment, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  House,
  Link2,
  Mail,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import {
  luminance,
  type Block,
  type Product,
  type Site,
  type Template,
  type Theme,
} from "@/lib/schemas/site";
import {
  defaultHeaderLayout,
  flatElements,
  resolveStyle,
  type Element,
  type Font,
  type HeaderLayout,
  type ResolvedStyle,
  type StyleOverrides,
} from "@/lib/schemas/page-v2";
import { catalogSite, type PageView } from "@/lib/schemas/to-v2";
import {
  catalogFor,
  categoryProducts,
  type CategoryMatch,
} from "@/templates/catalog";
import { cn } from "@/lib/utils";
import { safeMailto, safeUrl, videoEmbed } from "./blocks";
import { WallpaperLayer } from "./wallpaper";
import { CatalogCarousel, type CategoryLink } from "./catalog-carousel";
import { SocialIcon } from "./social-icons";

// Literal class names so Tailwind generates them.
const DESKTOP_COLUMNS: Record<number, string> = {
  1: "@5xl:grid-cols-1",
  2: "@5xl:grid-cols-2",
  3: "@5xl:grid-cols-3",
};

const NETWORKS: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
  twitter: "X",
  zalo: "Zalo",
  spotify: "Spotify",
  website: "Website",
  whatsapp: "WhatsApp",
  email: "Email",
};

/**
 * UI-01: renders a page config. Same component for the editor preview and (Sprint 3) the public page.
 * Pure: no hooks, no data fetching, so it renders on the server or client.
 */
// V2-06: the theme overrides the design-token variables that Tailwind classes read (src/styles/tokens.css),
// so text, spacing and width scale everywhere inside the page without touching each block.
export const FONT_SIZES = {
  xs: 0.75,
  sm: 0.8125,
  base: 0.875,
  lg: 1,
  xl: 1.125,
  "2xl": 1.375,
  "3xl": 1.75,
}; // rem, mirrors tokens.css
const FONT_SCALE = { sm: 0.9, lg: 1.12 } as const;
const SPACING = { compact: "0.2rem", relaxed: "0.3rem" } as const; // default --spacing is 0.25rem
const WIDTH = {
  narrow: { "--container-md": "24rem", "--container-3xl": "40rem" },
  wide: { "--container-md": "32rem", "--container-3xl": "56rem" },
} as const;

/** CSS variables for the optional font size, spacing and width steps; empty for the defaults. */
export function themeScaleVars(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {};
  if (theme.fontSize === "sm" || theme.fontSize === "lg")
    for (const [step, rem] of Object.entries(FONT_SIZES))
      vars[`--font-size-${step}`] =
        `${+(rem * FONT_SCALE[theme.fontSize]).toFixed(4)}rem`;
  if (theme.spacing === "compact" || theme.spacing === "relaxed")
    vars["--spacing"] = SPACING[theme.spacing];
  if (theme.width === "narrow" || theme.width === "wide")
    Object.assign(vars, WIDTH[theme.width]);
  return vars;
}

/** The CSS variable app/layout.tsx's next/font loader sets for a FONTS entry ("DM Sans" → --font-dm-sans). */
export const fontVar = (font: Font) =>
  `--font-${font.toLowerCase().replaceAll(" ", "-")}`;
export const fontStack = (font: Font) =>
  `"${font}", var(${fontVar(font)}), system-ui, sans-serif`;

/** Extra classes for button-like links: the button style's fill and the page's shadow choice. */
type Btn = {
  fill: string;
  shadow?: string;
  linkClass?: string;
  /** "Kính"/"Viền": surfaces with their own background (Bento tiles) drop it for the fill. */
  restyled?: boolean;
};
const NO_BTN: Btn = { fill: "" };
// Fixed class lists keyed by the schema enums: no user value reaches a class name.
const BUTTON_FILL = {
  solid: "",
  glass:
    "border border-[color-mix(in_srgb,var(--bio-accent),white_40%)] bg-[color-mix(in_srgb,var(--bio-accent)_35%,transparent)] text-inherit backdrop-blur-md",
  outline:
    "border-2 border-(--bio-accent) bg-transparent text-(color:--bio-accent)",
} as const;
const BUTTON_SHADOW = {
  none: "",
  soft: "shadow-soft",
  strong: "shadow-[0_8px_24px_rgb(0_0_0/0.25)]",
  hard: "shadow-[4px_4px_0_var(--bio-hard)]",
} as const;

/** Shadow only when the page sets one: today's default depends on the look (bento rows have one), not the style. */
export function buttonLook(theme: ResolvedStyle, style: StyleOverrides): Btn {
  return {
    fill: cn(
      BUTTON_FILL[theme.buttonStyle],
      theme.buttonText && "text-(color:--bio-button-text)",
    ),
    shadow: style.buttonShadow && BUTTON_SHADOW[style.buttonShadow],
    restyled: theme.buttonStyle !== "solid",
  };
}

/** A Bento tile with the button settings: its own `surface` unless the style replaces it, then fill and shadow. */
const tileLook = (base: string, surface: string, btn: Btn, shadow?: string) =>
  cn(base, !btn.restyled && surface, btn.fill, btn.shadow ?? shadow);

/** `base` with the button look; unchanged (same string) when there is none. */
const withBtn = (base: string, btn: Btn) =>
  btn.fill || btn.shadow ? cn(base, btn.fill, btn.shadow) : base;

type Drawn = Exclude<Element, { type: "legacy" }>;
export type WrapPreviewBlock = (
  element: Drawn,
  content: ReactNode,
  style?: CSSProperties,
) => ReactNode;
type Layout = NonNullable<Drawn["styles"]["layout"]>;

/** Elements that place page-level content; they never join a layout group. */
const STANDALONE = new Set<string>([
  "profile",
  "social-links",
  "catalog",
  "collection",
]);
/** The leading run of these forms the desktop side column (ARCHITECTURE.md §11a.3). */
const SIDE = new Set<string>(["profile", "social-links"]);
/** v2 types drawn by the v1 block components, and the v1 type each one is drawn as. */
const V1_TYPES: Partial<Record<Drawn["type"], string>> = {
  button: "link",
  card: "card",
  banner: "banner",
  video: "video",
  "product-grid": "shop",
  subscribe: "subscribe",
};

/** The element as the Block the existing components draw (same fields, v1 type name). */
function toBlock(el: Drawn): Block | null {
  const type = V1_TYPES[el.type];
  if (el.type === "button" && !el.props.text?.trim()) {
    const href = safeUrl(el.props.url);
    const text =
      href && !href.startsWith("/") ? new URL(href).hostname : undefined;
    return { ...el.props, id: el.id, type: "link", text };
  }
  return type ? ({ ...el.props, id: el.id, type } as Block) : null;
}

/**
 * V2-55: renders a v2 page (from pageViewFromConfig). Same component for the editor preview and the public page.
 * Pure: no hooks, no data fetching, so it renders on the server or client. `elements[]` order is render order:
 * no regions, allowlists, max counts or ranking (V2-56).
 */
/** V2-31: with `view`, renders that category or subcategory of the catalog instead of the root page. */
export function BioPage({
  site: page,
  view,
  wrapPreviewBlock,
  preview = false,
}: {
  site: PageView;
  view?: CategoryMatch;
  /** Dashboard previews leave out the floating page nav (the public page keeps it). */
  preview?: boolean;
  /** Surrounds the rendered blocks with editing controls in the draft preview. */
  wrapPreviewBlock?: WrapPreviewBlock;
}) {
  const theme = resolveStyle(page);
  const { look } = theme;
  const site = catalogSite(page);
  const dark = luminance(theme.bg) < 0.5;
  const cards = look === "cards";
  const bento = look === "bento";
  const sage = page.styleId === "sage";
  const { accent, radius } = theme;
  const btn = {
    ...buttonLook(theme, page.style),
    linkClass: sage
      ? "px-6 py-4 text-lg font-bold wrap-anywhere hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2"
      : undefined,
  };
  const style = {
    "--bio-accent": accent,
    "--bio-radius": `${radius}px`,
    "--bio-button-radius":
      theme.button === "rounded" ? `${Math.min(radius, 16)}px` : "999px",
    "--bio-surface": dark ? "rgb(255 255 255 / 0.08)" : "#ffffff",
    "--bio-muted": dark ? "rgb(247 247 247 / 0.65)" : "rgb(40 40 40 / 0.6)",
    // Only the cards look uses these, so other looks keep their exact markup.
    ...(cards && {
      "--bio-frame": dark ? "rgb(255 255 255 / 0.08)" : "rgb(40 40 40 / 0.05)",
      "--bio-ink": dark ? "#F7F7F7" : "#282828",
      "--bio-on-ink": dark ? "#282828" : "#ffffff",
    }),
    ...(bento && {
      "--bio-tile-radius": theme.button === "pill" ? "999px" : `${radius}px`,
      "--bio-frame": dark ? "rgb(255 255 255 / 0.08)" : "rgb(40 40 40 / 0.05)",
      "--bio-ink": theme.ink ?? "#282828", // #rrggbb only (ColorSchema)
      "--bio-on-accent": luminance(accent) < 0.6 ? "#ffffff" : "#282828",
      // A light "Màu đậm" pick flips the text on the ink tiles and banner to dark.
      "--bio-on-ink":
        luminance(theme.ink ?? "#282828") < 0.6 ? "#ffffff" : "#282828",
    }),
    background: theme.bg,
    color: dark ? "#F7F7F7" : "#282828",
    fontFamily: fontStack(theme.font),
    ...themeScaleVars(theme),
    // The Linktree-style fields add variables only when set, so a page without them renders as before.
    ...(theme.text && {
      color: theme.text,
      "--bio-muted": `color-mix(in srgb, ${theme.text} 65%, transparent)`,
    }),
    ...(theme.title && { "--bio-title": theme.title }),
    ...(theme.titleFont && { "--bio-title-font": fontStack(theme.titleFont) }),
    ...(theme.buttonText && { "--bio-button-text": theme.buttonText }),
    ...(theme.buttonShadow === "hard" && {
      "--bio-hard": theme.text ?? (dark ? "#F7F7F7" : "#282828"),
    }),
  } as CSSProperties;

  const shown = page.elements.filter(
    (el): el is Drawn => el.type !== "legacy" && el.visible,
  );

  /** Draws a run of elements: profile/socials/catalog alone, the rest in groups of consecutive equal `layout`. */
  const flow = (list: Drawn[]) => {
    const out: ReactNode[] = [];
    for (let i = 0; i < list.length;) {
      const el = list[i];
      if (el.type === "profile") {
        // Profile directly followed by its socials draws as v1's one header.
        const socials = list[i + 1]?.type === "social-links";
        out.push(
          <ProfileHeader
            key={el.id}
            site={site}
            look={look}
            socials={socials}
            layout={el.props.headerLayout ?? defaultHeaderLayout(page.styleId)}
            sage={sage}
            top={el === shown[0]}
          />,
        );
        i += socials ? 2 : 1;
      } else if (el.type === "social-links") {
        out.push(
          <div key={el.id} className="grid justify-items-center">
            <SocialList site={site} look={look} bare={sage} />
          </div>,
        );
        i++;
      } else if (el.type === "catalog") {
        out.push(
          <CatalogBlock
            key={el.id}
            el={el}
            site={site}
            wrap={wrapPreviewBlock}
          />,
        );
        i++;
      } else if (el.type === "collection") {
        const content = (
          <CollectionView
            el={el}
            site={site}
            theme={theme}
            btn={btn}
            columns={page.desktop.columns}
            wrapPreviewBlock={wrapPreviewBlock}
          />
        );
        out.push(
          <Fragment key={el.id}>
            {wrapPreviewBlock && el.children.some((child) => child.visible)
              ? wrapPreviewBlock(el, content)
              : content}
          </Fragment>,
        );
        i++;
      } else {
        const layout = el.styles.layout ?? "stack";
        let j = i + 1;
        while (
          j < list.length &&
          !STANDALONE.has(list[j].type) &&
          (list[j].styles.layout ?? "stack") === layout
        )
          j++;
        out.push(
          <Group
            key={el.id}
            layout={layout}
            elements={list.slice(i, j)}
            site={site}
            theme={theme}
            btn={btn}
            columns={page.desktop.columns}
            wrapPreviewBlock={wrapPreviewBlock}
          />,
        );
        i = j;
      }
    }
    return out;
  };

  const { mode } = page.desktop;
  let side = 0;
  while (side < shown.length && SIDE.has(shown[side].type)) side++;
  // Sage centers the leading profile in center mode. Split keeps its sticky side column.
  const left =
    mode === "grid" || !side || (sage && mode === "center")
      ? []
      : shown.slice(0, mode === "split" ? side + 1 : side);
  const column = cn(
    "mx-auto grid max-w-md gap-5 px-5 pt-8 pb-12 @5xl:gap-8 @5xl:px-10",
    mode === "grid" ? "@5xl:max-w-6xl" : "@5xl:max-w-3xl",
  );

  // Container queries: the same markup adapts to the phone preview, the desktop preview and the real page.
  return (
    <div
      id={cards ? "top" : undefined}
      data-preset={page.presetId}
      data-style={page.styleId}
      data-desktop={mode}
      data-button-style={page.style.buttonStyle}
      data-button-shadow={page.style.buttonShadow}
      style={style}
      className={cn(
        "@container min-h-full w-full",
        // clip, not hidden: the shapes must not scroll sideways, and the sticky desktop column must keep working.
        bento && "relative isolate overflow-x-clip",
        // The wallpaper layers sit behind the content inside this root.
        theme.wallpaper && "relative isolate",
        theme.title && "[&_:is(h1,h2)]:text-(color:--bio-title)",
        theme.titleFont && "[&_:is(h1,h2)]:font-(family-name:--bio-title-font)",
      )}
    >
      <WallpaperLayer
        wallpaper={theme.wallpaper}
        colors={theme}
        avatar={page.profile.avatar}
      />
      {bento && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10"
        >
          <span className="absolute top-8 -left-28 size-40 rotate-45 rounded-[2.5rem] bg-(--bio-ink)" />
          <span className="absolute top-40 -right-28 size-40 rotate-45 rounded-[2.5rem] bg-(--bio-accent)" />
        </div>
      )}
      {view ? (
        <div className={column}>
          <CategoryView
            site={site}
            view={view}
            look={look}
            carousel={flatElements(shown).some(
              (el) =>
                el.visible &&
                el.type === "catalog" &&
                el.props.layout === "carousel",
            )}
          />
        </div>
      ) : left.length ? (
        <div className="mx-auto grid max-w-2xl gap-5 px-2 pt-8 pb-12 @5xl:max-w-6xl @5xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @5xl:items-start @5xl:gap-10 @5xl:px-10">
          <div className="grid gap-5 @5xl:sticky @5xl:top-8">{flow(left)}</div>
          <div className="grid gap-5">{flow(shown.slice(left.length))}</div>
        </div>
      ) : (
        <div className={column}>{flow(shown)}</div>
      )}
      {cards && !view && !preview && (
        <PageNav
          blocks={shown
            .flatMap((el) =>
              el.type === "collection"
                ? el.children.filter((c) => c.visible)
                : [el],
            )
            .flatMap((el) => toBlock(el) ?? [])}
        />
      )}
      {cards && (
        <p className="mt-3 pb-6 text-center text-xs text-(--bio-muted)">
          Smart Link-in-Bio
        </p>
      )}
      {bento && (
        <p className="mt-3 pb-6 text-center text-xs text-(--bio-muted)">
          {`© ${site.profile.title}`}
        </p>
      )}
    </div>
  );
}

const SLIDE =
  "-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 scrollbar-none *:w-[78%] *:shrink-0 *:snap-start @5xl:*:w-[calc(50%-0.375rem)]";

/** Consecutive elements with the same `layout`: stack/list = 1 column, grid = 2 on phones, slide = scroller. */
function Group({
  layout,
  elements,
  site,
  theme,
  btn,
  columns,
  wrapPreviewBlock,
}: {
  layout: Layout;
  elements: Drawn[];
  site: Site;
  theme: ResolvedStyle;
  btn: Btn;
  columns: number;
  wrapPreviewBlock?: WrapPreviewBlock;
}) {
  const cards: Drawn[] = elements.filter((el) => el.type === "card");
  return (
    <div
      data-layout={layout}
      className={cn(
        layout === "slide"
          ? SLIDE
          : cn("grid gap-3", layout === "grid" && "grid-cols-2"),
        // Wide screens: list and grid use the page's desktop column count; stack stays 1 column.
        (layout === "list" || layout === "grid") && DESKTOP_COLUMNS[columns],
      )}
    >
      {elements.map((el) => {
        const content = renderElementView({
          el,
          site,
          look: theme.look,
          btn,
          // A card's tone is its position among the group's cards.
          tone: cards.indexOf(el),
        });
        const vars = elementVars(el.styles, theme.button);
        if (wrapPreviewBlock)
          return (
            <Fragment key={el.id}>
              {content && wrapPreviewBlock(el, content, vars)}
            </Fragment>
          );
        if (!vars) return <Fragment key={el.id}>{content}</Fragment>;
        // display:contents keeps grid spans; a scroller item needs a real box to take the slide width.
        return (
          <div
            key={el.id}
            style={vars}
            className={layout === "slide" ? undefined : "contents"}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}

type Collection = Extract<Drawn, { type: "collection" }>;
const COLLECTION_GROUP = {
  list: "stack",
  grid: "grid",
  carousel: "slide",
} as const;

/**
 * A collection: its title (h2) and visible children as one group. Showcase draws the first child large (bento's
 * featured tile; other looks a taller, larger-text row) and the rest as a list. Empty = nothing.
 */
function CollectionView({
  el,
  site,
  theme,
  btn,
  columns,
  wrapPreviewBlock,
}: {
  el: Collection;
  site: Site;
  theme: ResolvedStyle;
  btn: Btn;
  columns: number;
  wrapPreviewBlock?: WrapPreviewBlock;
}) {
  const kids = el.children.filter((c) => c.visible);
  if (!kids.length) return null;
  const { layout, title } = el.props;
  const group = (list: Drawn[], key: string, as: Layout = "stack") => {
    // The catalog element draws on its own, as at the top level.
    const out: ReactNode[] = [];
    for (let i = 0; i < list.length;) {
      const member = list[i];
      if (member.type === "catalog") {
        out.push(
          <CatalogBlock
            key={member.id}
            el={member}
            site={site}
            wrap={wrapPreviewBlock}
          />,
        );
        i++;
        continue;
      }
      let j = i + 1;
      while (j < list.length && list[j].type !== "catalog") j++;
      out.push(
        <Group
          key={key + i}
          layout={as}
          elements={list.slice(i, j)}
          site={site}
          theme={theme}
          btn={btn}
          columns={columns}
          wrapPreviewBlock={wrapPreviewBlock}
        />,
      );
      i = j;
    }
    return out;
  };
  const [first, ...rest] = kids;
  const featured =
    layout === "showcase" && first.type !== "catalog"
      ? renderElementView({
          el: first,
          site,
          look: theme.look,
          btn,
          tone: 0,
          featured: true,
        })
      : null;
  return (
    <section
      data-collection={layout}
      style={elementVars(el.styles, theme.button)}
      className="grid gap-3"
    >
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      {layout === "showcase" ? (
        <>
          <div
            data-featured=""
            className="text-base [&_a]:min-h-16 [&_a]:text-base"
          >
            {first.type === "catalog"
              ? group([first], "f")
              : featured && wrapPreviewBlock
                ? wrapPreviewBlock(first, featured)
                : featured}
          </div>
          {group(rest, "r")}
        </>
      ) : (
        group(kids, "g", COLLECTION_GROUP[layout])
      )}
    </section>
  );
}

/** An element's own colours and radius, as the variables its component reads. Values are #rrggbb / 0–40 (schema). */
function elementVars(
  styles: Drawn["styles"],
  button: ResolvedStyle["button"],
): CSSProperties | undefined {
  const vars: Record<string, string> = {};
  if (styles.bg) {
    const dark = luminance(styles.bg) < 0.5;
    vars["--bio-surface"] = styles.bg;
    vars.color = dark ? "#F7F7F7" : "#282828";
    vars["--bio-muted"] = dark
      ? "rgb(247 247 247 / 0.65)"
      : "rgb(40 40 40 / 0.6)";
  }
  if (styles.accent) {
    vars["--bio-accent"] = styles.accent;
    vars["--bio-on-accent"] =
      luminance(styles.accent) < 0.6 ? "#ffffff" : "#282828";
  }
  if (styles.radius !== undefined) {
    vars["--bio-radius"] = `${styles.radius}px`;
    if (button === "rounded")
      vars["--bio-button-radius"] = `${Math.min(styles.radius, 16)}px`;
  }
  return Object.keys(vars).length ? (vars as CSSProperties) : undefined;
}

const SPACER = { sm: "h-2", md: "h-6", lg: "h-12" } as const;

/** One element: the v2-only types here, the rest through the v1 block components. */
function renderElementView({
  el,
  site,
  look,
  btn,
  tone,
  featured,
}: {
  el: Drawn;
  site: Site;
  look: Template["look"];
  btn: Btn;
  tone: number;
  /** A showcase collection's first child: drawn as featured whatever its own setting. */
  featured?: boolean;
}) {
  switch (el.type) {
    case "text":
      return el.props.text ? (
        <p className="text-sm leading-relaxed whitespace-pre-line">
          {el.props.text}
        </p>
      ) : null;
    case "image": {
      const src = safeUrl(el.props.src);
      if (!src)
        return (
          <div className="grid aspect-video place-items-center rounded-(--bio-radius) bg-(--bio-surface) p-4 text-center text-xs text-(--bio-muted)">
            Thêm ảnh để hiện ở đây
          </div>
        );
      // A linked image is the link's only content, so it needs a name even without alt text.
      const alt = el.props.alt || (safeUrl(el.props.url) ? "Mở liên kết" : "");
      return (
        <MaybeLink
          url={el.props.url}
          trackId={el.id}
          className="block overflow-hidden rounded-(--bio-radius)"
        >
          <img alt={alt} src={src} className="w-full object-cover" />
        </MaybeLink>
      );
    }
    case "divider":
      return <hr className="border-current/15" />;
    case "spacer":
      return <div aria-hidden className={SPACER[el.props.size ?? "md"]} />;
    case "carousel": {
      const items = el.props.items ?? [];
      if (!items.length) return null;
      return (
        <section className="grid gap-3">
          {el.props.title && (
            <h2 className="text-base font-semibold">{el.props.title}</h2>
          )}
          <ul className={SLIDE}>
            {items.map((item, i) => {
              const image = safeUrl(item.thumbnail);
              return (
                <li key={i}>
                  <MaybeLink
                    url={item.url}
                    trackId={item.id || el.id}
                    className="block h-full overflow-hidden rounded-(--bio-radius) bg-(--bio-surface)"
                  >
                    {image && (
                      <img
                        alt=""
                        src={image}
                        className="aspect-video w-full object-cover"
                      />
                    )}
                    <span className="block p-4 text-sm font-semibold">
                      {item.text}
                    </span>
                  </MaybeLink>
                </li>
              );
            })}
          </ul>
        </section>
      );
    }
  }
  const block = toBlock(el);
  if (!block) return null;
  return look === "bento" ? (
    <BentoBlock
      block={block}
      site={site}
      featured={featured || ("featured" in el.props && !!el.props.featured)}
      tone={tone}
      btn={btn}
    />
  ) : (
    <BlockView block={block} site={site} look={look} btn={btn} />
  );
}

/** Cards look: DOM id of a section the bottom bar links to. */
const anchorId = (block: Block) => "b-" + encodeURIComponent(block.id);

/** Cards look: the white section card around shop and subscribe blocks. */
const CARD =
  "rounded-[calc(var(--bio-radius)+4px)] bg-(--bio-surface) p-6 shadow-soft";

/**
 * Cards look: floating bar to the top and the first shop and subscribe sections. Sticky, not fixed, so it also
 * stays inside the editor's phone and desktop frames, which scroll in a container.
 */
function PageNav({ blocks }: { blocks: Block[] }) {
  const shop = blocks.find((b) => b.type === "shop");
  const subscribe = blocks.find((b) => b.type === "subscribe");
  if (!shop && !subscribe) return null;
  const button = "grid size-14 place-items-center rounded-full";
  return (
    <nav
      aria-label="Điều hướng trang"
      className="sticky bottom-4 z-10 mx-auto w-fit rounded-full bg-[#282828] p-2"
    >
      <ul className="flex gap-2">
        <li>
          <a
            href="#top"
            aria-label="Trang chủ"
            className={cn(button, "relative bg-white text-[#282828]")}
          >
            <House aria-hidden className="size-6" />
            <span
              aria-hidden
              className="absolute top-3 right-3 size-2 rounded-full bg-(--bio-accent)"
            />
          </a>
        </li>
        {[
          { block: shop, label: "Cửa hàng", Icon: ShoppingBag },
          { block: subscribe, label: "Đăng ký", Icon: Mail },
        ].map(
          ({ block, label, Icon }) =>
            block && (
              <li key={label}>
                <a
                  href={"#" + anchorId(block)}
                  aria-label={block.navLabel || label}
                  className={cn(button, "bg-white/10 text-white")}
                >
                  <Icon aria-hidden className="size-6" />
                </a>
              </li>
            ),
        )}
      </ul>
    </nav>
  );
}

// Internal links use prefetch={false}: every prefetch passes the proxy's uncached page lookup.
/** Internal page address; each segment is encoded so stored text can never form another origin. */
const path = (...segments: string[]) =>
  "/" + segments.map(encodeURIComponent).join("/");

function categoryLink(
  site: Site,
  match: CategoryMatch,
  carousel: boolean,
): CategoryLink {
  const { category, subcategory } = match;
  const item = subcategory ?? category;
  const href = subcategory
    ? path(site.slug, category.slug, subcategory.slug)
    : path(site.slug, category.slug);
  const cover = carousel
    ? (safeUrl(item.cover) ??
      safeUrl(
        categoryProducts(site, match).find((product) => safeUrl(product.image))
          ?.image,
      ))
    : undefined;
  return { id: item.id, name: item.name, href, cover };
}

function CatalogBlock({
  el,
  site,
  wrap,
}: {
  el: Extract<Drawn, { type: "catalog" }>;
  site: Site;
  wrap?: WrapPreviewBlock;
}) {
  const carousel = el.props.layout === "carousel";
  const items = catalogFor(site).categories.map((category) =>
    categoryLink(site, { category }, carousel),
  );
  if (!items.length) return null;
  const Nav = carousel ? CatalogCarousel : ChipNav;
  const content = <Nav label="Danh mục" items={items} />;
  return wrap ? wrap(el, content) : content;
}

function ChipNav({
  label,
  items,
}: {
  label: string;
  items: { id: string; href: string; name: string }[];
}) {
  if (!items.length) return null;
  return (
    <nav aria-label={label} className="grid gap-3">
      <h2 className="text-base font-semibold">{label}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              prefetch={false}
              className="block rounded-(--bio-button-radius) bg-(--bio-surface) px-4 py-2 text-sm font-medium"
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** V2-31: /{slug}/{category}[/{sub}]: compact header, breadcrumbs, subcategories and the products. */
function CategoryView({
  site,
  view,
  look,
  carousel,
}: {
  site: Site;
  view: CategoryMatch;
  look: Template["look"];
  carousel: boolean;
}) {
  const { category, subcategory } = view;
  const { profile } = site;
  const avatar = safeUrl(profile.avatar);
  const root = path(site.slug);
  const Nav = carousel ? CatalogCarousel : ChipNav;
  const crumbs = [
    { href: root, name: profile.title },
    { href: path(site.slug, category.slug), name: category.name },
  ];
  if (subcategory)
    crumbs.push({
      href: path(site.slug, category.slug, subcategory.slug),
      name: subcategory.name,
    });
  return (
    <>
      <header>
        <Link
          href={root}
          prefetch={false}
          className="flex w-fit items-center gap-3"
        >
          {avatar ? (
            <img
              alt=""
              src={avatar}
              className="size-10 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden
              className="grid size-10 place-items-center rounded-full bg-(--bio-accent) text-sm font-semibold text-[#282828]"
            >
              {profile.title.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <span className="min-w-0 truncate text-sm font-semibold">
            {profile.title}
          </span>
        </Link>
      </header>
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs">
          {crumbs.map((crumb, i) => {
            const current = i === crumbs.length - 1;
            return (
              <li key={crumb.href} className="flex items-center gap-1.5">
                {i > 0 && (
                  <span aria-hidden className="text-(--bio-muted)">
                    /
                  </span>
                )}
                <Link
                  href={crumb.href}
                  prefetch={false}
                  aria-current={current ? "page" : undefined}
                  className={current ? "font-semibold" : "text-(--bio-muted)"}
                >
                  {crumb.name}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <h1 className="text-xl font-semibold tracking-tight @5xl:text-3xl">
        {(subcategory ?? category).name}
      </h1>
      {!subcategory && !!category.children.length && (
        <Nav
          label="Danh mục con"
          items={category.children.map((child) =>
            categoryLink(site, { category, subcategory: child }, carousel),
          )}
        />
      )}
      <ProductGrid products={categoryProducts(site, view)} look={look} />
    </>
  );
}

/** A scalloped badge outline: a circle whose radius waves 12 times. Fixed in code, never user CSS. */
const BURST = `polygon(${Array.from({ length: 96 }, (_, i) => {
  const a = (i / 96) * 2 * Math.PI;
  const r = 46 + 4 * Math.cos(12 * a);
  return `${(50 + r * Math.sin(a)).toFixed(2)}% ${(50 - r * Math.cos(a)).toFixed(2)}%`;
}).join(",")})`;

function ProfileHeader({
  site,
  look,
  socials,
  layout,
  sage,
  top,
}: {
  site: Site;
  look: Template["look"];
  /** The social-links element directly follows the profile element. */
  socials: boolean;
  layout: HeaderLayout;
  sage: boolean;
  /** The header is the page's first element, so the hero image may bleed to the top edge. */
  top: boolean;
}) {
  const cards = look === "cards";
  const bento = look === "bento";
  const { profile } = site;
  const avatar = safeUrl(profile.avatar);
  const hero = layout === "hero";
  const burst = layout === "burst";
  const coverLayout = layout === "cover";
  const cover = safeUrl(profile.cover);
  const heroImage = cover ?? avatar;
  const initial = profile.title.trim().charAt(0).toUpperCase();
  const coverAvatar = cn(
    "relative grid size-24 place-items-center rounded-full bg-white text-3xl font-bold text-[#202D23] ring-4 ring-white @5xl:size-28",
    cover && "-mt-12 @5xl:-mt-14",
  );
  return (
    <header
      data-header-layout={layout === "classic" ? undefined : layout}
      className="grid justify-items-center gap-2 text-center"
    >
      {hero ? (
        // Phones: full-bleed over the column's gutter (and top padding when first), fading into the page
        // background. Desktop: a tall rounded card capped so the sticky column never outgrows the screen.
        <div
          className={cn(
            "relative w-full @5xl:mx-0 @5xl:mt-0 @5xl:w-full @5xl:max-w-full",
            top && "-mx-5 -mt-8 w-[calc(100%+var(--spacing)*10)] max-w-none",
          )}
        >
          {heroImage ? (
            <img
              alt=""
              src={heroImage}
              className={cn(
                "aspect-4/5 max-h-140 w-full object-cover mask-b-from-50% @5xl:max-h-[60vh] @5xl:rounded-(--bio-radius)",
                !top && "rounded-(--bio-radius)",
              )}
            />
          ) : (
            <div
              aria-hidden
              className={cn(
                "aspect-4/5 max-h-140 w-full bg-linear-to-br from-(--bio-accent) to-(--bio-muted) mask-b-from-50% @5xl:max-h-[60vh] @5xl:rounded-(--bio-radius)",
                !top && "rounded-(--bio-radius)",
              )}
            />
          )}
          {/* Over the faded bottom, where the page background already shows through. */}
          <h1 className="absolute inset-x-5 bottom-3 text-3xl leading-[1.1] font-bold tracking-tight wrap-anywhere @5xl:text-4xl">
            {profile.title}
          </h1>
        </div>
      ) : burst ? (
        avatar ? (
          <img
            alt=""
            src={avatar}
            style={{ clipPath: BURST }}
            className="size-28 object-cover"
          />
        ) : (
          <span
            aria-hidden
            style={{ clipPath: BURST }}
            className="grid size-28 place-items-center bg-(--bio-accent) text-3xl font-semibold text-[#282828]"
          >
            {initial}
          </span>
        )
      ) : coverLayout ? (
        <>
          {cover && (
            <img
              alt=""
              src={cover}
              className="aspect-2/1 max-h-64 w-full rounded-3xl rounded-tr-[4rem] rounded-bl-[4rem] object-cover"
            />
          )}
          {avatar ? (
            <img
              alt=""
              src={avatar}
              className={cn(coverAvatar, "object-cover")}
            />
          ) : (
            <span aria-hidden className={coverAvatar}>
              {initial}
            </span>
          )}
        </>
      ) : null}
      {layout === "classic" && cover && (
        <img
          alt=""
          src={cover}
          className={
            cards
              ? // Phones: full-bleed over the column's gutter and top padding, fading into the page.
                // Desktop: rounded and capped so the sticky column never outgrows the screen.
                "-mx-5 -mt-8 h-105 w-[calc(100%+var(--spacing)*10)] max-w-none object-cover mask-b-from-60% @5xl:mx-0 @5xl:mt-0 @5xl:max-h-[45vh] @5xl:w-full @5xl:rounded-(--bio-radius)"
              : "mb-2 h-32 w-full rounded-(--bio-radius) object-cover"
          }
        />
      )}
      {layout === "classic" &&
        // Cards with a cover: the avatar overlaps the cover's faded bottom (Facebook-style); no placeholder there.
        !(cards && cover && !avatar) &&
        (avatar ? (
          <img
            alt=""
            src={avatar}
            className={
              cards && cover
                ? "relative -mt-28 size-28 rounded-full object-cover shadow-soft ring-4 ring-white"
                : bento
                  ? "size-24 rounded-full object-cover shadow-soft ring-4 ring-white"
                  : "size-20 rounded-full object-cover"
            }
          />
        ) : (
          <span
            aria-hidden
            className={
              bento
                ? "grid size-24 place-items-center rounded-full bg-white text-3xl font-bold text-(--bio-ink) shadow-soft"
                : "grid size-20 place-items-center rounded-full bg-(--bio-accent) text-2xl font-semibold text-[#282828]"
            }
          >
            {profile.title.trim().charAt(0).toUpperCase()}
          </span>
        ))}
      {!hero && (
        // Classic, Hero and Burst draw the name at one size (text-3xl, @5xl:text-4xl): picking a layout never resizes it.
        <h1
          className={cn(
            "max-w-full wrap-anywhere",
            burst
              ? "mt-1 text-3xl leading-[1.1] font-bold tracking-tight @5xl:text-4xl"
              : coverLayout
                ? "mt-3 text-3xl leading-tight font-extrabold tracking-tight wrap-anywhere @5xl:text-4xl"
                : cards
                  ? cn(
                      "text-3xl leading-[1.1] font-bold tracking-tight @5xl:text-4xl",
                      cover && !avatar && "-mt-16",
                    )
                  : bento
                    ? "mt-2 text-3xl font-bold tracking-tight"
                    : "text-3xl leading-[1.1] font-semibold tracking-tight @5xl:text-4xl",
          )}
        >
          {profile.title}
        </h1>
      )}
      {profile.subtitle && (
        <p
          className={cn(
            "max-w-full wrap-anywhere",
            bento
              ? "max-w-xs text-sm text-balance text-(--bio-muted)"
              : coverLayout
                ? "max-w-sm text-sm font-medium text-balance wrap-anywhere"
                : cn(cards ? "text-xl" : "text-sm", "text-(--bio-muted)"),
          )}
        >
          {profile.subtitle}
        </p>
      )}
      {socials && <SocialList site={site} look={look} bare={sage} />}
    </header>
  );
}

/** The page's social links (the social-links element). */
function SocialList({
  site,
  look,
  bare,
}: {
  site: Site;
  look: Template["look"];
  bare: boolean;
}) {
  const cards = look === "cards";
  const bento = look === "bento";
  const icons = bare || look !== "default";
  const { profile } = site;
  if (!profile.socials.length) return null;
  return (
    <ul
      className={
        icons
          ? "mt-3 flex flex-wrap justify-center gap-3"
          : "mt-1 flex flex-wrap justify-center gap-1.5"
      }
    >
      {profile.socials.map((social, i) => {
        const mailto =
          social.type === "email" ? safeMailto(social.url) : undefined;
        const href = mailto ?? safeUrl(social.url);
        // hasOwn: the type is user data and must not resolve to Object.prototype members.
        const name = Object.hasOwn(NETWORKS, social.type)
          ? NETWORKS[social.type]
          : social.type;
        return href ? (
          <li key={i}>
            <a
              href={href}
              data-block-id={"social-" + social.type}
              target={mailto ? undefined : "_blank"}
              rel="noopener noreferrer nofollow"
              aria-label={icons ? name : undefined}
              className={
                bare
                  ? "grid size-11 place-items-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-offset-2"
                  : cards
                    ? "grid size-14 place-items-center rounded-full bg-(--bio-surface) shadow-soft"
                    : bento
                      ? "grid size-12 place-items-center rounded-full bg-(--bio-surface) shadow-soft"
                      : "block rounded-full bg-(--bio-surface) px-3 py-1 text-xs font-medium"
              }
            >
              {icons ? (
                <SocialIcon
                  type={social.type}
                  className={bento ? "size-5" : "size-6"}
                />
              ) : (
                name
              )}
            </a>
          </li>
        ) : null;
      })}
    </ul>
  );
}

/** Wraps content in a safe external link when the block has a valid URL. */
function MaybeLink({
  url,
  trackId,
  className,
  children,
}: {
  url: unknown;
  /** Reported as block_id when a visitor clicks (AN-01). */
  trackId: string;
  className: string;
  children: ReactNode;
}) {
  const href = safeUrl(url);
  return href ? (
    <a
      href={href}
      data-block-id={trackId}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={className}
    >
      {children}
    </a>
  ) : (
    <div className={className}>{children}</div>
  );
}

function BlockView({
  block,
  site,
  look,
  btn = NO_BTN,
}: {
  block: Block;
  site: Site;
  look: Template["look"];
  btn?: Btn;
}) {
  const cards = look !== "default"; // bento reuses the cards look's shop areas
  const anchor = look === "cards" ? anchorId(block) : undefined; // bottom bar targets (Classic)
  switch (block.type) {
    case "link":
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className={withBtn(
            cn(
              "block rounded-(--bio-button-radius) bg-(--bio-accent) px-5 py-3.5 text-center text-sm font-semibold text-[#282828]",
              btn.linkClass,
            ),
            btn,
          )}
        >
          {block.text || block.title || "Liên kết"}
        </MaybeLink>
      );
    case "card": {
      const image = safeUrl(block.thumbnail);
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className={cn(
            "block overflow-hidden rounded-(--bio-radius) bg-(--bio-surface)",
            cards && "shadow-soft",
          )}
        >
          {image && (
            <img
              alt=""
              src={image}
              className="aspect-video w-full object-cover"
            />
          )}
          <span className="block p-4">
            <strong className="block text-sm font-semibold">
              {block.text || block.title}
            </strong>
            {block.subtext && (
              <span className="mt-1 block text-xs text-(--bio-muted)">
                {block.subtext}
              </span>
            )}
          </span>
        </MaybeLink>
      );
    }
    case "banner": {
      const image = safeUrl(block.thumbnail);
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className="relative block overflow-hidden rounded-(--bio-radius) bg-(--bio-accent) px-5 py-6 text-[#282828]"
        >
          {image && (
            <img
              alt=""
              src={image}
              className="absolute inset-0 size-full object-cover opacity-35"
            />
          )}
          <span className="relative block text-lg leading-snug font-semibold">
            {block.text || block.title}
          </span>
          {block.subtext && (
            <span className="relative mt-1 block text-sm">{block.subtext}</span>
          )}
        </MaybeLink>
      );
    }
    case "video": {
      const embed = videoEmbed(block.url);
      return (
        <figure className="overflow-hidden rounded-(--bio-radius) bg-(--bio-surface)">
          {embed ? (
            <iframe
              src={embed}
              title={block.title || "Video"}
              loading="lazy"
              allow="encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="aspect-video w-full border-0"
            />
          ) : (
            <div className="grid aspect-video place-items-center p-4 text-center text-xs text-(--bio-muted)">
              Dán link YouTube hoặc TikTok để hiện video
            </div>
          )}
          {block.title && (
            <figcaption className="px-4 py-3 text-sm font-semibold">
              {block.title}
            </figcaption>
          )}
        </figure>
      );
    }
    case "shop": {
      const groups = shopGroups(site);
      // The owner's external "Xem tất cả" link (card-style looks only, as before).
      const external = cards && safeUrl(block.viewAll) && (
        <MaybeLink
          url={block.viewAll}
          trackId={block.id}
          className={viewAllClass(cards)}
        >
          <span className="sr-only">Xem tất cả</span>
          {viewAllLabel(cards)}
        </MaybeLink>
      );
      if (!groups)
        return (
          <ShopSection
            id={anchor}
            title={block.title}
            link={external}
            products={catalogFor(site).products.filter(
              (p) => p.visible !== false,
            )}
            cards={cards}
          />
        );
      // One area per category; the wrapper carries the bottom bar's anchor and the page's vertical gap.
      return (
        <div id={anchor} className="col-span-full grid gap-5">
          {groups.sections.map(({ category, products }) => (
            <ShopSection
              key={category.id}
              title={category.name}
              link={
                <Link
                  href={path(site.slug, category.slug)}
                  prefetch={false}
                  aria-label={`Xem tất cả ${category.name}`}
                  className={viewAllClass(cards)}
                >
                  {viewAllLabel(cards)}
                </Link>
              }
              products={products}
              cards={cards}
            />
          ))}
          {!!groups.rest.length && (
            <ShopSection
              title={block.title || "Sản phẩm khác"}
              link={external}
              products={groups.rest}
              cards={cards}
            />
          )}
        </div>
      );
    }
    case "subscribe":
      // Opens the owner's own form in a new tab: LinkBio stores no email, so it shows no input either.
      return (
        <section
          id={anchor}
          className={cards ? cn(CARD, "grid gap-3") : "grid gap-2"}
        >
          {block.title && (
            <h2
              className={cn(cards ? "text-xl" : "text-base", "font-semibold")}
            >
              {block.title}
            </h2>
          )}
          {block.subtext && (
            <p className="text-sm leading-relaxed whitespace-pre-line text-(--bio-muted)">
              {block.subtext}
            </p>
          )}
          <MaybeLink
            url={block.url}
            trackId={block.id}
            className={cn(
              "mt-1 flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold",
              cards
                ? "rounded-full bg-(--bio-ink) text-(--bio-on-ink)"
                : withBtn(
                    "rounded-(--bio-button-radius) bg-(--bio-accent) text-[#282828]",
                    btn,
                  ),
            )}
          >
            <Mail aria-hidden className="size-4" />
            {block.text || "Đăng ký"}
          </MaybeLink>
        </section>
      );
    default:
      // Types outside the v1 set (carousel, events, …) are skipped instead of breaking the page.
      return null;
  }
}

// Bento tile tones by card index: ink gradient, ink, accent gradient, surface. Text on accent uses --bio-on-accent.
const TONES = [
  {
    tile: "bg-linear-to-br from-(--bio-ink) to-[color-mix(in_oklab,var(--bio-ink),white_25%)] text-(--bio-on-ink)",
    box: "bg-(--bio-on-ink) text-(--bio-ink)",
  },
  {
    tile: "bg-(--bio-ink) text-(--bio-on-ink)",
    box: "bg-(--bio-on-ink) text-(--bio-ink)",
  },
  {
    tile: "bg-linear-to-br from-(--bio-accent) to-[color-mix(in_oklab,var(--bio-accent),white_25%)] text-(--bio-on-accent)",
    box: "bg-white text-(--bio-accent)",
  },
  {
    tile: "bg-(--bio-surface) shadow-soft",
    box: "bg-(--bio-frame) text-(--bio-accent)",
  },
];

/** Bento look: hero blocks become the featured row; main/footer blocks become tiles, rows or the promo banner. */
function BentoBlock({
  block,
  site,
  featured,
  tone,
  btn,
}: {
  block: Block;
  site: Site;
  featured: boolean;
  tone: number;
  btn: Btn;
}) {
  const title = block.text || block.title;
  if (featured)
    return (
      <BentoRow block={block} title={title || "Liên kết"} btn={btn} featured />
    );
  switch (block.type) {
    case "card": {
      const { tile, box } = TONES[tone % TONES.length];
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className={tileLook(
            // Square-ish tiles: the corner steps but never the pill, which would turn them into ovals.
            "flex min-h-36 flex-col gap-4 rounded-(--bio-radius) p-5",
            tile,
            btn,
          )}
        >
          <span className="flex items-start justify-between gap-2">
            <BlockIcon block={block} className={box} />
            <ChevronRight aria-hidden className="size-5 shrink-0 opacity-70" />
          </span>
          <span className="mt-auto grid gap-0.5">
            <strong className="leading-snug font-bold">{title}</strong>
            {block.subtext && (
              <span className="text-xs opacity-80">{block.subtext}</span>
            )}
          </span>
        </MaybeLink>
      );
    }
    case "link":
      return <BentoRow block={block} title={title || "Liên kết"} btn={btn} />;
    case "subscribe":
      // The whole row opens the owner's form; LinkBio stores no email and shows no input.
      return (
        <BentoRow
          block={block}
          title={block.title || block.text || "Đăng ký"}
          btn={btn}
        />
      );
    case "banner": {
      const image = safeUrl(block.thumbnail);
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className={tileLook(
            "col-span-full flex items-center gap-4 overflow-hidden rounded-(--bio-tile-radius) p-6",
            "bg-linear-to-br from-(--bio-ink) to-[color-mix(in_oklab,var(--bio-ink),black_35%)] text-(--bio-on-ink)",
            btn,
          )}
        >
          <span className="grid min-w-0 flex-1 gap-2">
            <strong className="text-2xl leading-tight font-bold">
              {title}
            </strong>
            {block.subtext && (
              <span className="text-sm opacity-75">{block.subtext}</span>
            )}
            {/* Looks like a button, but the whole banner is the one link. */}
            {safeUrl(block.url) && (
              <span className="mt-2 flex w-fit items-center gap-2 rounded-full bg-(--bio-on-ink) px-4 py-2 text-sm font-semibold text-(--bio-ink)">
                Xem ngay
                <ArrowRight aria-hidden className="size-4" />
              </span>
            )}
          </span>
          {image && (
            <img
              alt=""
              src={image}
              className="w-28 shrink-0 rounded-[calc(var(--bio-radius)/2)] object-cover"
            />
          )}
        </MaybeLink>
      );
    }
    case "video":
      return (
        <div className="col-span-full">
          <BlockView block={block} site={site} look="default" />
        </div>
      );
    default:
      // shop (cards-look areas, already full width) and types the renderer skips.
      return <BlockView block={block} site={site} look="bento" />;
  }
}

/** Bento row: icon box, title, subtext and a chevron, all one link. The featured row sits on the accent gradient. */
function BentoRow({
  block,
  title,
  btn,
  featured = false,
}: {
  block: Block;
  title: string;
  btn: Btn;
  featured?: boolean;
}) {
  return (
    <MaybeLink
      url={block.url}
      trackId={block.id}
      className={tileLook(
        "col-span-full flex items-center gap-4 rounded-(--bio-tile-radius) p-4",
        featured
          ? "bg-linear-to-r from-(--bio-accent) to-[color-mix(in_oklab,var(--bio-accent),white_25%)] text-(--bio-on-accent)"
          : "bg-(--bio-surface)",
        btn,
        "shadow-soft",
      )}
    >
      <BlockIcon
        block={block}
        className={featured ? "bg-white text-(--bio-accent)" : TONES[3].box}
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <strong className="font-bold">{title}</strong>
        {block.subtext && (
          <span
            className={cn(
              "text-sm",
              featured ? "opacity-85" : "text-(--bio-muted)",
            )}
          >
            {block.subtext}
          </span>
        )}
      </span>
      <ChevronRight
        aria-hidden
        className={cn("size-5 shrink-0", !featured && "text-(--bio-muted)")}
      />
    </MaybeLink>
  );
}

// Last two host labels → network icon, so www., m., open. and vm. subdomains match too.
const HOST_ICONS = new Map([
  ["youtube.com", "youtube"],
  ["youtu.be", "youtube"],
  ["tiktok.com", "tiktok"],
  ["instagram.com", "instagram"],
  ["facebook.com", "facebook"],
  ["spotify.com", "spotify"],
  ["zalo.me", "zalo"],
  ["x.com", "twitter"],
  ["twitter.com", "twitter"],
]);

/** Bento icon box: the block's image, else the network of its link, else an icon for its type. */
function BlockIcon({ block, className }: { block: Block; className: string }) {
  const image = safeUrl(block.thumbnail);
  const href = safeUrl(block.url);
  // safeUrl returns a same-site path or an absolute URL it already parsed, so this never throws.
  const network =
    href && !href.startsWith("/")
      ? HOST_ICONS.get(new URL(href).hostname.split(".").slice(-2).join("."))
      : undefined;
  const Fallback =
    block.type === "link"
      ? Link2
      : block.type === "subscribe"
        ? Mail
        : Sparkles;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-11 shrink-0 place-items-center overflow-hidden rounded-[calc(var(--bio-radius)/2)]",
        className,
      )}
    >
      {image ? (
        <img alt="" src={image} className="size-full object-cover" />
      ) : network ? (
        <SocialIcon type={network} className="size-5" />
      ) : (
        <Fallback className="size-5" />
      )}
    </span>
  );
}

const SHOP_PER_CATEGORY = 6;

/**
 * Shop block areas: each top-level category with visible products (first 6, in category order), then the
 * visible products no category or subcategory lists. Null when no category has visible products.
 */
function shopGroups(site: Site) {
  const { categories, products } = catalogFor(site);
  const sections = categories.flatMap((category) => {
    const items = categoryProducts(site, { category });
    return items.length
      ? [{ category, products: items.slice(0, SHOP_PER_CATEGORY) }]
      : [];
  });
  if (!sections.length) return null;
  const placed = new Set(
    categories.flatMap((c) => [
      ...c.items,
      ...c.children.flatMap((s) => s.items),
    ]),
  );
  const rest = products.filter((p) => p.visible !== false && !placed.has(p.id));
  return { sections, rest };
}

const viewAllClass = (cards: boolean) =>
  cn(
    "ml-auto shrink-0 text-sm font-medium",
    cards ? "flex items-center gap-2" : "underline underline-offset-4",
  );

/** "Xem tất cả"; the cards look adds the round arrow button. */
const viewAllLabel = (cards: boolean) =>
  cards ? (
    <span
      aria-hidden
      className="grid size-11 place-items-center rounded-full bg-(--bio-frame)"
    >
      <ArrowUpRight className="size-5" />
    </span>
  ) : (
    "Xem tất cả"
  );

/** One product area of the shop block: heading, optional "Xem tất cả" link, product grid. */
function ShopSection({
  id,
  title,
  link,
  products,
  cards,
}: {
  id?: string;
  title?: string;
  link?: ReactNode;
  products: Product[];
  cards: boolean;
}) {
  const heading = title && (
    <h2 className={cn(cards ? "text-xl" : "text-base", "font-semibold")}>
      {title}
    </h2>
  );
  return (
    <section
      id={id}
      className={cn(
        cards && CARD,
        "col-span-full grid",
        cards ? "gap-4" : "gap-3",
      )}
    >
      {link ? (
        <div className="flex items-center gap-3">
          {heading}
          {link}
        </div>
      ) : (
        heading
      )}
      <ProductGrid products={products} look={cards ? "cards" : "default"} />
    </section>
  );
}

/** Fixed locale per currency, so the server and the browser print the same text. */
function priceLabel(price: Product["price"], currency?: string) {
  if (typeof price === "string") return price.trim();
  if (price == null) return "";
  if (!currency) return new Intl.NumberFormat("vi-VN").format(price);
  try {
    return new Intl.NumberFormat(
      currency.toUpperCase() === "VND" ? "vi-VN" : "en-US",
      { style: "currency", currency },
    ).format(price);
  } catch {
    return `${price} ${currency}`; // RangeError: malformed currency code
  }
}

/** Product cards of the shop block and category views; each opens the product's affiliate link. */
function ProductGrid({
  products,
  look = "default",
}: {
  products: Product[];
  look?: Template["look"];
}) {
  return products.length ? (
    <ul
      className={
        look !== "default"
          ? "grid grid-cols-2 gap-x-3 gap-y-5 @5xl:grid-cols-3"
          : "grid grid-cols-2 gap-3 @5xl:grid-cols-4"
      }
    >
      {products.map((product) => {
        const image = safeUrl(product.image);
        const url = product.affiliateUrl || product.url;
        if (look !== "default") {
          const price = priceLabel(product.price, product.currency);
          return (
            <li key={product.id}>
              <MaybeLink url={url} trackId={product.id} className="grid gap-2">
                <span className="relative block aspect-square overflow-hidden rounded-(--bio-radius) bg-(--bio-frame)">
                  {image && (
                    <img
                      alt=""
                      src={image}
                      className="size-full object-cover"
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full bg-(--bio-surface)"
                  >
                    <ArrowUpRight className="size-4" />
                  </span>
                </span>
                <span className="line-clamp-2 text-sm font-bold">
                  {product.title}
                </span>
                {price && <span className="text-2xl">{price}</span>}
              </MaybeLink>
            </li>
          );
        }
        return (
          <li key={product.id}>
            <MaybeLink
              url={url}
              trackId={product.id}
              className="block h-full overflow-hidden rounded-(--bio-radius) bg-(--bio-surface)"
            >
              {image && (
                <img
                  alt=""
                  src={image}
                  className="aspect-square w-full bg-white object-cover"
                />
              )}
              <span className="block p-3">
                <span className="line-clamp-2 block text-xs font-semibold">
                  {product.title}
                </span>
              </span>
            </MaybeLink>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="rounded-(--bio-radius) bg-(--bio-surface) p-4 text-center text-xs text-(--bio-muted)">
      Chưa có sản phẩm
    </p>
  );
}
