import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import {
  PageConfigSchema,
  REGIONS,
  regionBlocks,
  type Site,
} from "@/lib/schemas/site";
import {
  catalogSite,
  pageViewFromConfig,
  type PageView,
} from "@/lib/schemas/to-v2";
import { templates } from "@/templates";
import { findCategory } from "@/templates/catalog";
import { BioPage } from "./BioPage";
import { clickables, parityConfigs } from "./parity-fixtures";

const html = (page: PageView, category?: string) =>
  renderToStaticMarkup(
    <BioPage
      site={page}
      view={
        category
          ? (findCategory(catalogSite(page), category) ?? undefined)
          : undefined
      }
    />,
  );
const v2 = (elements: object[], extra: object = {}) =>
  pageViewFromConfig(
    {
      schemaVersion: 2,
      presetId: "classic",
      styleId: "dark",
      profile: {
        title: "Son",
        socials: [{ type: "instagram", url: "https://instagram.com/son" }],
      },
      elements,
      ...extra,
    },
    "son-shop",
  );
const el = (id: string, type: string, props: object = {}, more = {}) => ({
  id,
  type,
  props,
  ...more,
});
const PROFILE = [el("el-profile", "profile"), el("el-socials", "social-links")];
const XSS = "<img src=x onerror=alert(1)>";
const ids = (out: string) => clickables(out).ids;

describe("v1 → v2 render parity (V2-55)", () => {
  // Recorded from the v1 renderer (regions, allow/max, ranking) before it was replaced.
  const v1 = JSON.parse(
    readFileSync("src/lib/renderer/v1-parity.json", "utf8"),
  ) as Record<string, { ids: string[]; hrefs: string[] }>;
  const configs = parityConfigs();

  it("covers every starter and the 4 templates", () => {
    expect(configs.map(([name]) => name).sort()).toEqual(
      Object.keys(v1).sort(),
    );
  });

  for (const [name, config] of configs)
    it(`shows the same block ids and links as v1: ${name}`, () => {
      expect(clickables(html(pageViewFromConfig(config, "son-shop")))).toEqual(
        v1[name],
      );
    });
});

describe("v1 pages over the v2 limits still render (V2-55)", () => {
  /** Block ids v1 draws, in order (the v1 region functions are the oracle). */
  const v1Drawn = (config: unknown) => {
    const site = { ...PageConfigSchema.parse(config), slug: "x" } as Site;
    const tpl = templates[site.template] ?? templates.classic;
    return REGIONS.flatMap((n) => regionBlocks(site, tpl, n)).map((b) => b.id);
  };
  const link = (id: string, text = id) => ({
    id,
    type: "link",
    text,
    url: `https://a.vn/${id.length}`,
  });
  const v1 = (blocks: object[], extra: object = {}) => ({
    schemaVersion: 1,
    template: "classic",
    profile: { title: "Son", socials: [] },
    blocks,
    layout: { main: { blocks: blocks.map((b) => (b as { id: string }).id) } },
    ...extra,
  });
  const LONG_ID = "x".repeat(150);
  const products = Array.from({ length: 501 }, (_, i) => ({
    id: `p${i}`,
    title: `P${i}`,
    url: `https://shopee.vn/p${i}`,
  }));
  const cases: [string, ReturnType<typeof v1>, (id: string) => string][] = [
    [
      "long block id",
      v1([link("a"), link(LONG_ID), link("b")]),
      (id) => (id === LONG_ID ? "el-block" : id),
    ],
    [
      "long source",
      v1([link("a")], {
        source: { platform: "p".repeat(500), pageId: "i".repeat(500) },
      }),
      (id) => id,
    ],
    [
      "101 blocks",
      v1(Array.from({ length: 101 }, (_, i) => link(`l${i}`))),
      (id) => id,
    ],
    [
      "501 products",
      v1([{ id: "s", type: "shop", title: "Shop" }], {
        catalog: { products, collections: [] },
      }),
      (id) => id,
    ],
    [
      "long title and texts",
      v1(
        [
          link("a", "t".repeat(400)),
          { id: "c", type: "card", text: "c", subtext: "s".repeat(3000) },
        ],
        {
          profile: {
            title: "T".repeat(400),
            about: "A".repeat(3000),
            socials: [],
          },
        },
      ),
      (id) => id,
    ],
  ];

  for (const [name, config, idOf] of cases)
    it(name, () => {
      const page = pageViewFromConfig(config, "son-shop");
      expect(page).toBeTruthy();
      expect(
        page.elements
          .filter(
            (e) =>
              e.visible &&
              !e.id.startsWith("el-profile") &&
              !e.id.startsWith("el-socials"),
          )
          .map((e) => e.id),
      ).toEqual(v1Drawn(config).map(idOf));
      expect(() => html(page)).not.toThrow();
    });

  it("keeps the original id of a long-id block that becomes legacy", () => {
    const page = pageViewFromConfig(
      v1([{ id: LONG_ID, type: "custom", title: "Old" }]),
      "son-shop",
    );
    const legacy = page.elements.find((e) => e.type === "legacy")!;
    expect(legacy.id).toBe("el-block");
    expect(legacy.type === "legacy" && legacy.props.block.id).toBe(LONG_ID);
  });

  it("renders all 501 products and 101 links, but a v2 save still applies the limits", () => {
    const shop = pageViewFromConfig(cases[3][1], "son-shop");
    expect(ids(html(shop)).filter((id) => /^p\d+$/.test(id))).toHaveLength(501);
    const links = pageViewFromConfig(cases[2][1], "son-shop");
    expect(ids(html(links))).toHaveLength(101);
    for (const page of [shop, links]) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { slug, ...config } = page;
      expect(PageConfigV2Schema.safeParse(config).success).toBe(false);
    }
  });
});

describe("BioPage v2 elements", () => {
  it("renders in array order, without ranking, and skips hidden and legacy elements", () => {
    const out = html(
      v2([
        ...PROFILE,
        el("b2", "button", { text: "Second", url: "https://a.vn/2" }),
        el("b1", "button", { text: "First", url: "https://a.vn/1" }),
        el(
          "off",
          "button",
          { text: "Off", url: "https://a.vn/off" },
          { visible: false },
        ),
        el("old", "legacy", {
          block: { id: "old", type: "events", title: "Old" },
        }),
      ]),
    );
    expect(ids(out)).toEqual(["social-instagram", "b2", "b1"]);
    expect(out).not.toContain("Off");
    expect(out).not.toContain("Old");
  });

  it("groups consecutive elements with the same layout", () => {
    const out = html(
      v2(
        [
          ...PROFILE,
          el("a", "button", { text: "a" }, { styles: { layout: "list" } }),
          el("b", "button", { text: "b" }, { styles: { layout: "list" } }),
          el("c", "card", { text: "c" }, { styles: { layout: "grid" } }),
          el("d", "card", { text: "d" }, { styles: { layout: "slide" } }),
          el("e", "button", { text: "e" }),
        ],
        { desktop: { mode: "center", columns: 3 } },
      ),
    );
    const groups = [
      ...out.matchAll(/<div data-layout="(\w+)" class="([^"]*)"/g),
    ];
    expect(groups.map(([, layout]) => layout)).toEqual([
      "list",
      "grid",
      "slide",
      "stack",
    ]);
    const [list, grid, slide, stack] = groups.map(([, , cls]) => cls);
    expect(list).toBe("grid gap-3 @5xl:grid-cols-3");
    expect(grid).toBe("grid gap-3 grid-cols-2 @5xl:grid-cols-3");
    expect(slide).toContain("overflow-x-auto");
    expect(stack).toBe("grid gap-3");
  });

  it("places the side run in the desktop column per mode", () => {
    const elements = [
      ...PROFILE,
      el("v", "video", { title: "Clip" }),
      el("b", "button", { text: "Go", url: "https://a.vn" }),
    ];
    const sticky = (out: string) =>
      out.match(
        /<div class="grid gap-5 @5xl:sticky @5xl:top-8">(.*?)<\/div><div class="grid gap-5">/,
      )?.[1];
    const center = html(
      v2(elements, { desktop: { mode: "center", columns: 2 } }),
    );
    expect(sticky(center)).toContain("<h1");
    expect(sticky(center)).not.toContain("Clip");
    const split = html(
      v2(elements, { desktop: { mode: "split", columns: 2 } }),
    );
    expect(sticky(split)).toContain("Clip");
    expect(sticky(split)).not.toContain('data-block-id="b"');
    const grid = html(v2(elements, { desktop: { mode: "grid", columns: 3 } }));
    expect(sticky(grid)).toBeUndefined();
    expect(grid).toContain("@5xl:max-w-6xl");
    // No leading profile/socials: one column in every mode, the profile where the owner put it.
    const moved = html(
      v2([elements[2], ...PROFILE], { desktop: { mode: "split", columns: 2 } }),
    );
    expect(sticky(moved)).toBeUndefined();
    expect(moved.indexOf("Clip")).toBeLessThan(moved.indexOf("<h1"));
  });

  it("draws social links on their own when they don't follow the profile", () => {
    const out = html(
      v2([el("el-socials", "social-links"), el("el-profile", "profile")]),
    );
    expect(out.indexOf('data-block-id="social-instagram"')).toBeLessThan(
      out.indexOf("<header"),
    );
    expect(out.match(/<header.*?<\/header>/)![0]).not.toContain("social-");
    // Without the element, no socials at all.
    expect(html(v2([el("el-profile", "profile")]))).not.toContain("social-");
  });

  it("applies element styles to that element only", () => {
    const out = html(
      v2([
        ...PROFILE,
        el(
          "a",
          "button",
          { text: "a" },
          { styles: { accent: "#112233", radius: 4 } },
        ),
        el("b", "card", { text: "b" }, { styles: { bg: "#ffffff" } }),
        el("c", "button", { text: "c" }),
      ]),
    );
    expect(out).toContain(
      '<div style="--bio-accent:#112233;--bio-on-accent:#ffffff;--bio-radius:4px" class="contents">',
    );
    // Dark page, light element background: the element's text turns dark.
    expect(out).toContain(
      '<div style="--bio-surface:#ffffff;color:#282828;--bio-muted:rgb(40 40 40 / 0.6)" class="contents">',
    );
    expect(out.match(/ style="/g)).toHaveLength(3); // root + 2 overridden elements
    // Pill buttons stay pills when an element radius is set.
    expect(out).not.toContain("--bio-button-radius:4px");
  });

  it("rejects style values outside the allowlist", () => {
    for (const styles of [
      { bg: "red;background:url(x)" },
      { accent: "#12345" },
      { radius: 99 },
      { color: "#ffffff" },
    ])
      expect(() =>
        v2([el("a", "button", { text: "a" }, { styles })]),
      ).toThrow();
  });

  it("renders text escaped, keeping line breaks", () => {
    const out = html(v2([el("t", "text", { text: `${XSS}\nline 2` })]));
    expect(out).toContain(
      '<p class="text-sm leading-relaxed whitespace-pre-line">&lt;img src=x onerror=alert(1)&gt;\nline 2</p>',
    );
    expect(out).not.toContain("<img src=x");
    expect(html(v2([el("t", "text", { text: "" })]))).not.toContain("<p");
  });

  it("renders images with the owner's alt text and a safe link", () => {
    const out = html(
      v2([
        el("i", "image", {
          src: "https://img.vn/a.png",
          alt: XSS,
          url: "https://a.vn/i",
        }),
      ]),
    );
    expect(out).toContain(
      `<a href="https://a.vn/i" data-block-id="i" target="_blank" rel="noopener noreferrer nofollow"`,
    );
    expect(out).toContain(
      '<img alt="&lt;img src=x onerror=alert(1)&gt;" src="https://img.vn/a.png"',
    );
    // A linked image without alt text still names the link; a plain one is decorative.
    expect(
      html(
        v2([
          el("i", "image", {
            src: "https://img.vn/a.png",
            url: "https://a.vn",
          }),
        ]),
      ),
    ).toContain('alt="Mở liên kết"');
    expect(
      html(v2([el("i", "image", { src: "https://img.vn/a.png" })])),
    ).toContain('<img alt="" src="https://img.vn/a.png"');
    expect(html(v2([el("i", "image", {})]))).toContain(
      "Thêm ảnh để hiện ở đây",
    );
  });

  it("renders divider and spacer as decoration only", () => {
    const out = html(
      v2([el("d", "divider"), el("s", "spacer", { size: "lg" })]),
    );
    expect(out).toContain('<hr class="border-current/15"/>');
    expect(out).toContain('<div aria-hidden="true" class="h-12"></div>');
    expect(ids(out)).toEqual([]);
  });

  it("renders a carousel as a scroller of item links", () => {
    const out = html(
      v2([
        el("car", "carousel", {
          title: XSS,
          items: [
            { id: "i1", text: "One", url: "https://a.vn/1" },
            { text: XSS, thumbnail: "https://img.vn/2.png" },
          ],
        }),
      ]),
    );
    expect(ids(out)).toEqual(["i1"]);
    expect(out).toContain("One");
    expect(out).not.toContain("<img src=x");
    expect(out.split("&lt;img src=x").length - 1).toBe(2);
    expect(html(v2([el("car", "carousel", { items: [] })]))).not.toContain(
      "<section",
    );
  });

  it("rejects javascript: URLs in every new element type", () => {
    const bad = "javascript:alert(1)";
    for (const element of [
      el("i", "image", { src: bad }),
      el("i", "image", { src: "https://img.vn/a.png", url: bad }),
      el("c", "carousel", { items: [{ url: bad }] }),
      el("c", "carousel", { items: [{ thumbnail: bad }] }),
    ])
      expect(() => v2([element])).toThrow();
  });

  it("drops javascript: URLs even when the schema was bypassed", () => {
    const page = v2([
      el("i", "image", { src: "https://img.vn/a.png", url: "https://a.vn" }),
      el("c", "carousel", {
        items: [{ id: "c1", text: "x", url: "https://a.vn" }],
      }),
      el("t", "text", { text: "x" }),
      el("d", "divider"),
      el("s", "spacer"),
    ]);
    const bad = "javascript:alert(1)";
    for (const e of page.elements) {
      if (e.type === "image") Object.assign(e.props, { src: bad, url: bad });
      if (e.type === "carousel")
        Object.assign(e.props.items![0], { url: bad, thumbnail: bad });
    }
    const out = html(page);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<a ");
  });

  it("draws the catalog element's chips where it is placed", () => {
    const catalog = {
      products: [{ id: "p1", title: "One", url: "https://shopee.vn/p1" }],
      collections: [],
      categories: [
        { id: "c1", slug: "lam-dep", name: "Làm đẹp", items: ["p1"] },
      ],
    };
    const out = html(
      v2(
        [
          ...PROFILE,
          el("el-catalog", "catalog"),
          el("b", "button", { text: "After", url: "https://a.vn" }),
        ],
        { catalog },
      ),
    );
    expect(out).toContain('href="/son-shop/lam-dep"');
    expect(out.indexOf('aria-label="Danh mục"')).toBeLessThan(
      out.indexOf("After"),
    );
    // No catalog element: no chips.
    expect(html(v2(PROFILE, { catalog }))).not.toContain(
      'aria-label="Danh mục"',
    );
    // Category view of a v2 page.
    const view = html(v2(PROFILE, { catalog }), "lam-dep");
    expect(view).toContain("Làm đẹp</h1>");
    expect(view).toContain('data-block-id="p1"');
  });

  it("renders catalog carousel covers and falls back to an image on a visible product", () => {
    const catalog = {
      products: [
        {
          id: "hidden",
          title: "Hidden",
          url: "https://shop.example/hidden",
          image: "/img/lamp.svg",
          visible: false,
        },
        {
          id: "visible",
          title: "Visible",
          url: "https://shop.example/visible",
          image: "/img/bag.svg",
        },
      ],
      collections: [],
      categories: [
        {
          id: "c1",
          slug: "nha-bep",
          name: "Nhà bếp",
          cover: "/img/mug.svg",
          items: ["visible"],
        },
        {
          id: "c2",
          slug: "tui-xach",
          name: "Túi xách",
          items: ["hidden", "visible"],
        },
      ],
    };
    const out = html(
      v2([...PROFILE, el("el-catalog", "catalog", { layout: "carousel" })], {
        catalog,
      }),
    );
    expect(out).toContain('aria-label="Danh mục tiếp theo"');
    expect(out).toContain('href="/son-shop/nha-bep"');
    expect(out).toContain('src="/img/mug.svg"');
    expect(out).toContain('src="/img/bag.svg"');
    expect(out).not.toContain("/img/lamp.svg");
  });

  it("draws featured elements as the bento accent row, only in the bento look", () => {
    const featured = [
      ...PROFILE,
      el("f", "button", { text: "Top", url: "https://a.vn", featured: true }),
    ];
    const row = (out: string) =>
      out.match(/<a [^>]*data-block-id="f".*?<\/a>/)![0];
    expect(row(html(v2(featured, { styleId: "bento" })))).toContain(
      "from-(--bio-accent)",
    );
    expect(row(html(v2(featured, { styleId: "light" })))).not.toContain(
      "from-(--bio-accent)",
    );
  });
});

describe("BioPage header layouts (Thiết kế header)", () => {
  const withLayout = (headerLayout?: string, profile: object = {}) =>
    v2(
      [
        el("el-profile", "profile", headerLayout ? { headerLayout } : {}),
        el("el-socials", "social-links"),
      ],
      {
        profile: {
          title: "Son",
          subtitle: "Bio",
          avatar: "https://cdn.example.com/a.png",
          socials: [{ type: "instagram", url: "https://instagram.com/son" }],
          ...profile,
        },
      },
    );
  const header = (out: string) => out.match(/<header[\s\S]*?<\/header>/)![0];

  it("draws classic exactly as a page without the setting", () => {
    expect(html(withLayout("classic"))).toBe(html(withLayout()));
    expect(header(html(withLayout()))).not.toContain("data-header-layout");
  });

  it.each(["hero", "burst"])(
    "draws %s with the name as h1, the bio and the socials",
    (layout) => {
      const out = header(html(withLayout(layout)));
      expect(out).toContain(`data-header-layout="${layout}"`);
      expect(out).toMatch(/<h1[^>]*>Son<\/h1>/);
      expect(out).toContain("Bio");
      expect(out).toContain('href="https://instagram.com/son"');
      expect(out).toContain('src="https://cdn.example.com/a.png"');
      expect(out).toMatchSnapshot();
    },
  );

  it("hero prefers the cover and falls back to a gradient without images", () => {
    const cover = header(
      html(withLayout("hero", { cover: "https://cdn.example.com/c.png" })),
    );
    expect(cover).toContain('src="https://cdn.example.com/c.png"');
    expect(cover).not.toContain("a.png");
    const none = header(html(withLayout("hero", { avatar: undefined })));
    expect(none).not.toContain("<img");
    expect(none).toContain("bg-linear-to-br");
  });

  it("cards look with a cover keeps the avatar, overlapping the cover", () => {
    const page = (profile: object) =>
      header(
        html(
          v2([el("el-profile", "profile")], {
            styleId: "light", // look: "cards"
            profile: {
              title: "Son",
              cover: "https://cdn.example.com/c.png",
              ...profile,
            },
          }),
        ),
      );
    const both = page({ avatar: "https://cdn.example.com/a.png" });
    expect(both).toContain('src="https://cdn.example.com/c.png"');
    expect(both).toMatch(
      /<img[^>]*src="https:\/\/cdn\.example\.com\/a\.png"[^>]*-mt-28/,
    );
    // No avatar: the cover alone, with the name pulled up over it as before.
    const coverOnly = page({});
    expect(coverOnly).not.toContain("a.png");
    expect(coverOnly).toContain("-mt-16");
  });

  it("burst clips the avatar with the fixed polygon", () => {
    expect(header(html(withLayout("burst")))).toMatch(
      /<img[^>]*style="clip-path:polygon\(50\.00% 0\.00%,/,
    );
  });

  it.each(["hero", "burst"])(
    "drops a javascript: avatar in %s even when the schema was bypassed",
    (layout) => {
      const page = withLayout(layout);
      page.profile.avatar = "javascript:alert(1)";
      const out = header(html(page));
      expect(out).not.toContain("javascript:");
      expect(out).not.toMatch(/<img[^>]*src=/);
      expect(out).toMatch(/<h1[^>]*>Son<\/h1>/);
    },
  );
});

describe("BioPage collections and the email social", () => {
  const LINK = el("k1", "button", { text: "Một", url: "https://a.vn/1" });
  const collection = (
    layout: string,
    children: object[] = [
      LINK,
      el("k2", "button", { text: "Hai", url: "https://a.vn/2" }),
      el("k3", "card", { text: "Ba", url: "https://a.vn/3" }),
    ],
    more: object = {},
  ) => ({
    id: "col",
    type: "collection",
    props: { title: "Bộ sưu tập", layout },
    children,
    ...more,
  });

  it.each(["list", "grid", "carousel", "showcase"])(
    "draws a %s collection with its title and children",
    (layout) => {
      const out = html(v2([...PROFILE, collection(layout)]));
      expect(out).toContain(`data-collection="${layout}"`);
      expect(out).toContain(
        '<h2 class="text-base font-semibold">Bộ sưu tập</h2>',
      );
      expect(ids(out)).toEqual(["social-instagram", "k1", "k2", "k3"]);
      expect(out).toMatchSnapshot();
    },
  );

  it("lays children out per layout: list stack, grid 2 columns, carousel scroller, showcase first featured", () => {
    const group = (layout: string) =>
      html(v2([collection(layout)])).match(/data-layout="(\w+)"/g);
    expect(group("list")).toEqual(['data-layout="stack"']);
    expect(group("grid")).toEqual(['data-layout="grid"']);
    expect(group("carousel")).toEqual(['data-layout="slide"']);
    const showcase = html(v2([collection("showcase")]));
    expect(showcase.indexOf("data-featured")).toBeLessThan(
      showcase.indexOf('data-block-id="k1"'),
    );
    expect(showcase.indexOf('data-block-id="k1"')).toBeLessThan(
      showcase.indexOf('data-layout="stack"'),
    );
  });

  it("draws nothing for hidden or empty collections and skips hidden children", () => {
    expect(html(v2([collection("list", [], {})]))).not.toContain(
      "data-collection",
    );
    expect(
      html(v2([collection("list", undefined, { visible: false })])),
    ).not.toContain("data-collection");
    const out = html(
      v2([collection("list", [{ ...LINK, visible: false }, el("k9", "text")])]),
    );
    expect(out).not.toContain('data-block-id="k1"');
    // Only an empty text left: the collection still draws its title.
    expect(out).toContain("data-collection");
  });

  it("drops unsafe URLs in children even when the schema was bypassed", () => {
    const page = v2([collection("list")]);
    const c = page.elements[0] as Extract<
      (typeof page.elements)[number],
      { type: "collection" }
    >;
    (c.children[0].props as { url: string }).url = "javascript:alert(1)";
    (c.children[1].props as { url: string }).url = "mailto:a@b.vn";
    const out = html(page);
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("mailto:");
    expect(ids(out)).toEqual(["k3"]);
  });

  it("renders the email social as mailto: without a new tab, and only for type email", () => {
    const out = html(
      v2(PROFILE, {
        profile: {
          title: "Son",
          socials: [{ type: "email", url: "mailto:son@shop.vn" }],
        },
      }),
    );
    expect(out).toContain(
      '<a href="mailto:son@shop.vn" data-block-id="social-email" rel="noopener noreferrer nofollow"',
    );
    // Bypassing the schema: mailto: on another type, or with headers, is dropped.
    const page = v2(PROFILE);
    page.profile.socials = [
      { type: "website", url: "mailto:son@shop.vn" },
      { type: "email", url: "mailto:son@shop.vn?bcc=x@y.vn" },
      { type: "email", url: "mailto:son@shop.vn\r\nbcc:x@y.vn" },
    ];
    expect(html(page)).not.toContain("mailto:");
  });
});

describe("BioPage Lá xanh style", () => {
  const links = [
    ...PROFILE,
    el("portfolio", "button", { text: "Portfolio", url: "/portfolio" }),
  ];
  const page = () => v2(links, { styleId: "sage" });

  it("renders the cover, initials, social links and buttons from a saved config", () => {
    const { slug, ...config } = page();
    const out = html(
      pageViewFromConfig(JSON.parse(JSON.stringify(config)), slug),
    );
    expect(out).toContain('data-style="sage"');
    expect(out).toContain('data-header-layout="cover"');
    // No stock photo: without its own cover the header is just the avatar.
    expect(out).not.toContain("<img");
    expect(out).toContain(">S</span>");
    expect(out).toContain("--bio-accent:#FCFCF7");
    expect(out).toContain('aria-label="Instagram"');
    expect(ids(out)).toEqual(["social-instagram", "portfolio"]);
  });

  it("uses the profile's own cover and avatar, and honors an explicit classic layout", () => {
    const d = page();
    d.profile.cover = "https://example.com/cover.jpg";
    d.profile.avatar = "https://example.com/avatar.jpg";
    const out = html(d);
    expect(out).toContain(`src="${d.profile.cover}"`);
    expect(out).toContain(`src="${d.profile.avatar}"`);
    expect(out).not.toContain("sage-cover.webp");

    const profile = d.elements[0];
    if (profile.type !== "profile")
      throw new Error("Expected a profile element");
    profile.props.headerLayout = "classic";
    expect(html(d)).not.toContain('data-header-layout="cover"');
  });
});

describe("BioPage button, text and colour settings (Linktree-style)", () => {
  const LINK = el("a", "button", { text: "a", url: "https://example.com/a" });
  const page = (style: object, styleId = "dark", elements = [LINK]) =>
    html(v2([...PROFILE, ...elements], { styleId, style }));
  /** The class of the link with data-block-id="a". */
  const linkClass = (out: string) =>
    /<a [^>]*data-block-id="a"[^>]*class="([^"]*)"/.exec(out)![1];
  const root = (out: string) => /^<div [^>]*>/.exec(out)![0];
  const SOLID =
    "block rounded-(--bio-button-radius) bg-(--bio-accent) px-5 py-3.5 text-center text-sm font-semibold text-[#282828]";

  it("adds nothing for a page that sets none of the fields", () => {
    const out = page({});
    expect(linkClass(out)).toBe(SOLID);
    expect(root(out)).not.toMatch(
      /data-button|--bio-title|--bio-hard|--bio-button-text|:is\(h1/,
    );
    // Setting the style's own defaults draws the same buttons.
    expect(linkClass(page({ buttonStyle: "solid" }))).toBe(SOLID);
  });

  it("outline: transparent, accent border and label", () => {
    const out = page({ buttonStyle: "outline" });
    expect(linkClass(out)).toBe(
      "block rounded-(--bio-button-radius) px-5 py-3.5 text-center text-sm font-semibold border-2 border-(--bio-accent) bg-transparent text-(color:--bio-accent)",
    );
    expect(root(out)).toContain('data-button-style="outline"');
  });

  it("glass: translucent accent, blur, 1px border, page text colour", () => {
    const cls = linkClass(page({ buttonStyle: "glass" }));
    expect(cls).toContain(
      "bg-[color-mix(in_srgb,var(--bio-accent)_35%,transparent)]",
    );
    expect(cls).toMatch(/(^| )border( |$)/);
    expect(cls).toContain("backdrop-blur-md");
    expect(cls).toContain("text-inherit");
    expect(cls).not.toContain("bg-(--bio-accent)");
  });

  it("the button text colour wins over each style's label colour", () => {
    for (const buttonStyle of ["solid", "glass", "outline"]) {
      const out = page({ buttonStyle, buttonText: "#112233" });
      const cls = linkClass(out);
      expect(cls).toContain("text-(color:--bio-button-text)");
      expect(cls).not.toMatch(
        /text-\[#282828\]|text-inherit|text-\(color:--bio-accent\)/,
      );
      expect(root(out)).toContain("--bio-button-text:#112233");
    }
  });

  it("draws each shadow; hard uses the page text colour", () => {
    expect(linkClass(page({ buttonShadow: "none" }))).toBe(SOLID);
    expect(linkClass(page({ buttonShadow: "soft" }))).toBe(
      `${SOLID} shadow-soft`,
    );
    expect(linkClass(page({ buttonShadow: "strong" }))).toBe(
      `${SOLID} shadow-[0_8px_24px_rgb(0_0_0/0.25)]`,
    );
    const hard = page({ buttonShadow: "hard" });
    expect(linkClass(hard)).toBe(`${SOLID} shadow-[4px_4px_0_var(--bio-hard)]`);
    expect(root(hard)).toContain("--bio-hard:#F7F7F7");
    expect(root(page({ buttonShadow: "hard", text: "#abcdef" }))).toContain(
      "--bio-hard:#abcdef",
    );
  });

  it("bento rows keep their soft shadow unless the page picks another, and take the button style", () => {
    expect(linkClass(page({}, "bento"))).toContain("shadow-soft");
    const none = linkClass(page({ buttonShadow: "none" }, "bento"));
    expect(none).not.toContain("shadow");
    const outline = linkClass(page({ buttonStyle: "outline" }, "bento"));
    expect(outline).toContain("border-2 border-(--bio-accent) bg-transparent");
    expect(outline).not.toContain("bg-(--bio-surface)");
  });

  it("bento cards, banner and the featured row take the button settings too", () => {
    const tiles = [
      el("c", "card", { text: "Card", url: "https://example.com/c" }),
      el("b", "banner", { text: "Banner", url: "https://example.com/b" }),
      el("f", "button", { text: "Top", url: "https://a.vn", featured: true }),
    ];
    const tile = (out: string, id: string) =>
      new RegExp(`<a [^>]*data-block-id="${id}"[^>]*class="([^"]*)"`).exec(
        out,
      )![1];
    // Default: each tile keeps its own surface and the page radius (22px).
    const plain = page({}, "bento", tiles);
    expect(tile(plain, "c")).toContain("bg-linear-to-br from-(--bio-ink)");
    expect(tile(plain, "f")).toContain("from-(--bio-accent)");
    expect(root(plain)).toContain("--bio-tile-radius:22px");
    // Kính + strong shadow + button text colour + Viên thuốc: on every tile, replacing its surface.
    const glass = page(
      {
        buttonStyle: "glass",
        buttonShadow: "strong",
        buttonText: "#112233",
        button: "pill",
      },
      "bento",
      tiles,
    );
    for (const id of ["c", "b", "f"]) {
      const cls = tile(glass, id);
      expect(cls).toContain("backdrop-blur-md");
      expect(cls).toContain("shadow-[0_8px_24px_rgb(0_0_0/0.25)]");
      expect(cls).toContain("text-(color:--bio-button-text)");
      expect(cls).not.toMatch(/bg-linear-to/);
    }
    // Rows and the banner become pills; cards keep the page radius so they never turn into ovals.
    expect(tile(glass, "f")).toContain("rounded-(--bio-tile-radius)");
    expect(tile(glass, "b")).toContain("rounded-(--bio-tile-radius)");
    expect(tile(glass, "c")).toContain("rounded-(--bio-radius)");
    expect(root(glass)).toContain("--bio-tile-radius:999px");
  });

  it("applies the page text, title colour and title font", () => {
    const out = page({
      font: "DM Sans",
      text: "#123456",
      title: "#654321",
      titleFont: "Inter",
    });
    const r = root(out);
    expect(r).toContain("color:#123456");
    expect(r).toContain(
      "--bio-muted:color-mix(in srgb, #123456 65%, transparent)",
    );
    expect(r).toContain("--bio-title:#654321");
    expect(r).toContain(
      "font-family:&quot;DM Sans&quot;, var(--font-dm-sans), system-ui, sans-serif",
    );
    expect(r).toContain(
      "--bio-title-font:&quot;Inter&quot;, var(--font-inter), system-ui, sans-serif",
    );
    expect(r).toContain("[&amp;_:is(h1,h2)]:text-(color:--bio-title)");
    expect(r).toContain(
      "[&amp;_:is(h1,h2)]:font-(family-name:--bio-title-font)",
    );
  });

  it("element overrides still win: the element's accent colours its outline", () => {
    const out = page({ buttonStyle: "outline" }, "dark", [
      el(
        "a",
        "button",
        { text: "a", url: "https://example.com/a" },
        { styles: { accent: "#112233" } },
      ),
    ]);
    expect(out).toMatch(
      /<div style="--bio-accent:#112233;[^"]*" class="contents"><a [^>]*class="[^"]*border-\(--bio-accent\)/,
    );
  });
});

describe("BioPage wallpaper (Hình nền)", () => {
  /** Built valid, then the wallpaper set directly, so unsafe values reach the renderer too. */
  const page = (wallpaper: object | undefined, avatar?: string) => {
    const p = v2(PROFILE, {
      styleId: "light",
      profile: { title: "Son", avatar },
    });
    p.style.wallpaper = wallpaper as PageView["style"]["wallpaper"];
    return html(p);
  };
  const layer = (out: string) =>
    /<div aria-hidden="true" data-wallpaper="[^"]*"[^>]*>.*?<\/div>(?=<div class="mx-auto)/.exec(
      out,
    )?.[0];
  const root = (out: string) => /^<div [^>]*>/.exec(out)![0];

  it("draws nothing extra without a wallpaper or for a plain fill", () => {
    const plain = page(undefined);
    expect(plain).not.toContain("data-wallpaper");
    expect(root(plain)).not.toContain("isolate");
    expect(page({ type: "fill" })).not.toContain("data-wallpaper");
    // A fill keeps the solid background colour on the root.
    expect(root(page({ type: "fill" }))).toContain("background:#F7F7F7");
  });

  it("gradient: preset stops, custom stops with bg/accent defaults", () => {
    expect(layer(page({ type: "gradient", preset: "orange" }))).toContain(
      "linear-gradient(135deg, #fdba74, #ea580c)",
    );
    expect(
      layer(page({ type: "gradient", preset: "orange", from: "#112233" })),
    ).toContain("linear-gradient(135deg, #112233, #CBD77E)");
    expect(layer(page({ type: "gradient" }))).toContain(
      "linear-gradient(135deg, #F7F7F7, #CBD77E)",
    );
    const out = page({ type: "gradient", preset: "orange" });
    expect(root(out)).toContain("relative isolate");
    expect(layer(out)).toContain("absolute inset-0 -z-10");
  });

  it("animate: only on gradients, behind motion-safe", () => {
    const anim = layer(page({ type: "gradient", animate: true }))!;
    expect(anim).toContain(
      "motion-safe:animate-[bio-wallpaper_15s_ease_infinite]",
    );
    expect(anim).toContain("background-size:200% 200%");
    expect(anim).not.toMatch(/(^|[" ])animate-\[/);
    expect(
      layer(page({ type: "pattern", animate: true, noise: true })),
    ).not.toContain("animate-");
  });

  it("pattern: tinted from the accent over bg", () => {
    const out = layer(page({ type: "pattern", pattern: "stripes" }))!;
    expect(out).toContain("repeating-linear-gradient(45deg");
    expect(out).toContain("color-mix(in srgb, #CBD77E 45%, transparent)");
  });

  it("noise: a grain layer for any type", () => {
    for (const type of ["fill", "gradient", "image"]) {
      const out = page({ type, noise: true });
      expect(out, type).toMatch(
        /data-noise="true"[^>]*pointer-events|class="absolute inset-0 opacity-25 mix-blend-overlay"/,
      );
      expect(out).toContain("feTurbulence");
    }
    expect(page({ type: "gradient" })).not.toContain("feTurbulence");
  });

  it("blur: the avatar, blurred; no avatar = plain fill", () => {
    const out = layer(
      page({ type: "blur" }, "https://cdn.example.com/me.jpg"),
    )!;
    expect(out).toMatch(
      /<img alt="" src="https:\/\/cdn.example.com\/me.jpg"[^>]*blur-3xl/,
    );
    expect(page({ type: "blur" })).not.toContain("data-wallpaper");
  });

  it("image and video: safe URLs only", () => {
    expect(
      layer(page({ type: "image", image: "https://cdn.example.com/bg.jpg" })),
    ).toMatch(
      /<img alt="" src="https:\/\/cdn.example.com\/bg.jpg"[^>]*object-cover/,
    );
    const video = layer(
      page({ type: "video", video: "https://cdn.example.com/bg.mp4" }),
    )!;
    expect(video).toMatch(
      /<video aria-hidden="true" autoPlay="" muted="" loop="" playsInline="" preload="metadata" src="https:\/\/cdn.example.com\/bg.mp4"/,
    );
    for (const w of [
      { type: "image", image: "javascript:alert(1)" },
      { type: "video", video: "javascript:alert(1)" },
      { type: "image" },
      { type: "video", video: "data:video/mp4;base64,AAAA" },
    ]) {
      const out = page(w);
      expect(out, JSON.stringify(w)).not.toContain("data-wallpaper");
      expect(out).not.toContain("javascript:");
    }
  });
});
