/* eslint-disable @next/next/no-img-element -- user images come from many hosts; next/image needs each host configured. */
import type { CSSProperties, ReactNode } from "react";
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
  regionBlocks,
  REGIONS,
  themeOf,
  variantOf,
  type Block,
  type Product,
  type RegionName,
  type Site,
  type Template,
  type Theme,
} from "@/lib/schemas/site";
import { templates } from "@/templates";
import {
  catalogFor,
  categoryProducts,
  type CategoryMatch,
} from "@/templates/catalog";
import { cn } from "@/lib/utils";
import { safeUrl, videoEmbed } from "./blocks";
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

/** V2-31: with `view`, renders that category or subcategory of the catalog instead of the root page. */
export function BioPage({ site, view }: { site: Site; view?: CategoryMatch }) {
  const tpl = templates[site.template] ?? templates.classic;
  const theme = themeOf(site, tpl);
  const dark = luminance(theme.bg) < 0.5;
  const cards = tpl.look === "cards";
  const bento = tpl.look === "bento";
  const accent = theme.accent ?? "#CBD77E";
  const radius = Number(theme.radius ?? 24);
  const style = {
    "--bio-accent": accent,
    "--bio-radius": `${radius}px`,
    "--bio-button-radius":
      theme.button === "rounded" ? `${Math.min(radius, 16)}px` : "999px",
    "--bio-surface": dark ? "rgb(255 255 255 / 0.08)" : "#ffffff",
    "--bio-muted": dark ? "rgb(247 247 247 / 0.65)" : "rgb(40 40 40 / 0.6)",
    // Only the cards look uses these, so other templates keep their exact markup.
    ...(cards && {
      "--bio-frame": dark ? "rgb(255 255 255 / 0.08)" : "rgb(40 40 40 / 0.05)",
      "--bio-ink": dark ? "#F7F7F7" : "#282828",
      "--bio-on-ink": dark ? "#282828" : "#ffffff",
    }),
    ...(bento && {
      "--bio-frame": dark ? "rgb(255 255 255 / 0.08)" : "rgb(40 40 40 / 0.05)",
      "--bio-ink": theme.ink ?? "#282828", // #rrggbb only (ThemeSchema)
      "--bio-on-accent": luminance(accent) < 0.6 ? "#ffffff" : "#282828",
      // A light "Màu đậm" pick flips the text on the ink tiles and banner to dark.
      "--bio-on-ink":
        luminance(theme.ink ?? "#282828") < 0.6 ? "#ffffff" : "#282828",
    }),
    background: theme.bg,
    color: dark ? "#F7F7F7" : "#282828",
    // shortcut: only Sora is loaded (layout.tsx); other fonts fall back to the system font until a font loader exists.
    fontFamily: `"${theme.font ?? "Sora"}", var(--font-sora), system-ui, sans-serif`,
    ...themeScaleVars(theme),
  } as CSSProperties;

  const region = (name: RegionName) => {
    const blocks = regionBlocks(site, tpl, name);
    if (!blocks.length) return null;
    const variant = name === "main" ? variantOf(site, tpl, name) : "list";
    return (
      <div
        data-region={name}
        className={cn(
          variant === "carousel"
            ? "-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 scrollbar-none *:w-[78%] *:shrink-0 *:snap-start @5xl:*:w-[calc(50%-0.375rem)]"
            : cn("grid gap-3", variant === "grid-2" && "grid-cols-2"),
          // Wide screens: the main list/grid uses the template's desktop column count.
          name === "main" &&
            variant !== "carousel" &&
            DESKTOP_COLUMNS[tpl.desktopColumns],
        )}
      >
        {blocks.map((block) =>
          bento ? (
            <BentoBlock
              key={block.id}
              block={block}
              site={site}
              featured={name === "hero"}
              // A card's tone is its position among the region's cards.
              tone={blocks.filter((b) => b.type === "card").indexOf(block)}
            />
          ) : (
            <BlockView
              key={block.id}
              block={block}
              site={site}
              look={tpl.look}
            />
          ),
        )}
      </div>
    );
  };

  const column = cn(
    "mx-auto grid max-w-md gap-5 px-5 pt-8 pb-12 @5xl:gap-8 @5xl:px-10",
    tpl.desktop === "grid" ? "@5xl:max-w-6xl" : "@5xl:max-w-3xl",
  );
  const categories = catalogFor(site).categories.map((c) => ({
    id: c.id,
    href: path(site.slug, c.slug),
    name: c.name,
  }));
  const shown = REGIONS.flatMap((name) => regionBlocks(site, tpl, name));
  // A shop block grouped by category already gives each category its own area and link.
  const groupedShop =
    shown.some((b) => b.type === "shop") && !!shopGroups(site);
  const categoryNav = !groupedShop && (
    <ChipNav label="Danh mục" items={categories} />
  );

  // Container queries: the same markup adapts to the phone preview, the desktop preview and the real page.
  return (
    <div
      id={cards ? "top" : undefined}
      data-template={tpl.id}
      data-desktop={tpl.desktop}
      style={style}
      className={cn(
        "@container min-h-full w-full",
        // clip, not hidden: the shapes must not scroll sideways, and the sticky desktop column must keep working.
        bento && "relative isolate overflow-x-clip",
      )}
    >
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
          <CategoryView site={site} view={view} look={tpl.look} />
        </div>
      ) : tpl.desktop !== "grid" ? (
        // Desktop: the profile stays on the left while the content scrolls on the right ("center" keeps only
        // the profile there, "split" also the hero). Phones: one column, same order.
        <div className="mx-auto grid max-w-md gap-5 px-5 pt-8 pb-12 @5xl:max-w-6xl @5xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @5xl:items-start @5xl:gap-10 @5xl:px-10">
          <div className="grid gap-5 @5xl:sticky @5xl:top-8">
            <ProfileHeader site={site} look={tpl.look} />
            {tpl.desktop === "split" && region("hero")}
          </div>
          <div className="grid gap-5">
            {tpl.desktop === "center" && region("hero")}
            {region("main")}
            {categoryNav}
            {region("footer")}
          </div>
        </div>
      ) : (
        <div className={column}>
          <ProfileHeader site={site} look={tpl.look} />
          {region("hero")}
          {region("main")}
          {categoryNav}
          {region("footer")}
        </div>
      )}
      {cards && !view && <PageNav blocks={shown} />}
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

/** Compact list of links to category pages (client navigation through next/link). */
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
}: {
  site: Site;
  view: CategoryMatch;
  look: Template["look"];
}) {
  const { category, subcategory } = view;
  const { profile } = site;
  const avatar = safeUrl(profile.avatar);
  const root = path(site.slug);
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
          <span className="text-sm font-semibold">{profile.title}</span>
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
      {!subcategory && (
        <ChipNav
          label="Danh mục con"
          items={category.children.map((c) => ({
            id: c.id,
            href: path(site.slug, category.slug, c.slug),
            name: c.name,
          }))}
        />
      )}
      <ProductGrid products={categoryProducts(site, view)} look={look} />
    </>
  );
}

function ProfileHeader({ site, look }: { site: Site; look: Template["look"] }) {
  const cards = look === "cards";
  const bento = look === "bento";
  const { profile } = site;
  const cover = safeUrl(profile.cover);
  const avatar = safeUrl(profile.avatar);
  return (
    <header className="grid justify-items-center gap-2 text-center">
      {cover && (
        <img
          alt=""
          src={cover}
          className={
            cards
              ? // Phones: full-bleed over the column's gutter and top padding, fading into the page.
                // Desktop: rounded and capped so the sticky column never outgrows the screen.
                "-mx-5 -mt-8 h-[420px] w-[calc(100%+var(--spacing)*10)] max-w-none object-cover mask-b-from-60% @5xl:mx-0 @5xl:mt-0 @5xl:max-h-[45vh] @5xl:w-full @5xl:rounded-(--bio-radius)"
              : "mb-2 h-32 w-full rounded-(--bio-radius) object-cover"
          }
        />
      )}
      {!(cards && cover) &&
        (avatar ? (
          <img
            alt=""
            src={avatar}
            className={
              bento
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
      <h1
        className={
          cards
            ? cn(
                "text-[2.75rem] leading-[1.05] font-bold tracking-tight",
                cover && "-mt-16",
              )
            : bento
              ? "mt-2 text-3xl font-bold tracking-tight"
              : "text-xl font-semibold tracking-tight @5xl:text-3xl"
        }
      >
        {profile.title}
      </h1>
      {profile.subtitle && (
        <p
          className={
            bento
              ? "max-w-xs text-sm text-balance text-(--bio-muted)"
              : cn(cards ? "text-xl" : "text-sm", "text-(--bio-muted)")
          }
        >
          {profile.subtitle}
        </p>
      )}
      {profile.about && (
        // The editor labels this field "chỉ hiện trên desktop".
        <p className="hidden max-w-xl text-sm whitespace-pre-line text-(--bio-muted) @5xl:block">
          {profile.about}
        </p>
      )}
      {!!profile.socials.length && (
        <ul
          className={
            look === "default"
              ? "mt-1 flex flex-wrap justify-center gap-1.5"
              : "mt-3 flex flex-wrap justify-center gap-3"
          }
        >
          {profile.socials.map((social, i) => {
            const href = safeUrl(social.url);
            // hasOwn: the type is user data and must not resolve to Object.prototype members.
            const name = Object.hasOwn(NETWORKS, social.type)
              ? NETWORKS[social.type]
              : social.type;
            return href ? (
              <li key={i}>
                <a
                  href={href}
                  data-block-id={"social-" + social.type}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  aria-label={look === "default" ? undefined : name}
                  className={
                    cards
                      ? "grid size-14 place-items-center rounded-full bg-(--bio-surface) shadow-soft"
                      : bento
                        ? "grid size-12 place-items-center rounded-full bg-(--bio-surface) shadow-soft"
                        : "block rounded-full bg-(--bio-surface) px-3 py-1 text-xs font-medium"
                  }
                >
                  {look === "default" ? (
                    name
                  ) : (
                    <SocialIcon
                      type={social.type}
                      className={bento ? "size-5" : "size-6"}
                    />
                  )}
                </a>
              </li>
            ) : null;
          })}
        </ul>
      )}
    </header>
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
}: {
  block: Block;
  site: Site;
  look: Template["look"];
}) {
  const cards = look !== "default"; // bento reuses the cards look's shop areas
  const anchor = look === "cards" ? anchorId(block) : undefined; // bottom bar targets (Classic)
  switch (block.type) {
    case "link":
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className="block rounded-(--bio-button-radius) bg-(--bio-accent) px-5 py-3.5 text-center text-sm font-semibold text-[#282828]"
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
                : "rounded-(--bio-button-radius) bg-(--bio-accent) text-[#282828]",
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
  { tile: "bg-(--bio-ink) text-(--bio-on-ink)", box: "bg-(--bio-on-ink) text-(--bio-ink)" },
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
}: {
  block: Block;
  site: Site;
  featured: boolean;
  tone: number;
}) {
  const title = block.text || block.title;
  if (featured)
    return <BentoRow block={block} title={title || "Liên kết"} featured />;
  switch (block.type) {
    case "card": {
      const { tile, box } = TONES[tone % TONES.length];
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className={cn(
            "flex min-h-36 flex-col gap-4 rounded-(--bio-radius) p-5",
            tile,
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
      return <BentoRow block={block} title={title || "Liên kết"} />;
    case "subscribe":
      // The whole row opens the owner's form; LinkBio stores no email and shows no input.
      return (
        <BentoRow
          block={block}
          title={block.title || block.text || "Đăng ký"}
        />
      );
    case "banner": {
      const image = safeUrl(block.thumbnail);
      return (
        <MaybeLink
          url={block.url}
          trackId={block.id}
          className="col-span-full flex items-center gap-4 overflow-hidden rounded-(--bio-radius) bg-linear-to-br from-(--bio-ink) to-[color-mix(in_oklab,var(--bio-ink),black_35%)] p-6 text-(--bio-on-ink)"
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
  featured = false,
}: {
  block: Block;
  title: string;
  featured?: boolean;
}) {
  return (
    <MaybeLink
      url={block.url}
      trackId={block.id}
      className={cn(
        "col-span-full flex items-center gap-4 rounded-(--bio-radius) p-4 shadow-soft",
        featured
          ? "bg-linear-to-r from-(--bio-accent) to-[color-mix(in_oklab,var(--bio-accent),white_25%)] text-(--bio-on-accent)"
          : "bg-(--bio-surface)",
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
    <>
      Xem tất cả
      <span
        aria-hidden
        className="grid size-11 place-items-center rounded-full bg-(--bio-frame)"
      >
        <ArrowUpRight className="size-5" />
      </span>
    </>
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
                      className="size-full object-contain p-4"
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full bg-(--bio-surface)"
                  >
                    <ArrowUpRight className="size-4" />
                  </span>
                </span>
                <span className="line-clamp-2 text-lg font-bold">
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
                  className="aspect-square w-full bg-white object-contain p-3"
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
