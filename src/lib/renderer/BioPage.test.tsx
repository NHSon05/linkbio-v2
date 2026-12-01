import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/schemas/site";
import {
  catalogSite,
  pageViewFromConfig,
  type PageView,
} from "@/lib/schemas/to-v2";
import { findCategory, type CategoryMatch } from "@/templates/catalog";
import { BioPage, FONT_SIZES, themeScaleVars } from "./BioPage";
import { starters } from "./parity-fixtures";

const render = (config: object) =>
  renderToStaticMarkup(<BioPage site={pageViewFromConfig(config, "test")} />);

const page = (blocks: Block[], extra: object = {}) =>
  render({
    schemaVersion: 1,
    template: "classic",
    profile: { title: "Son", socials: [] },
    blocks,
    layout: { main: { blocks: blocks.map((b) => b.id) } },
    ...extra,
  });

describe("BioPage", () => {
  it("renders each v1 block type", () => {
    const html = page([
      { id: "l", type: "link", text: "Shopee", url: "https://shopee.vn" },
      { id: "c", type: "card", text: "Card title", subtext: "Card body" },
      { id: "b", type: "banner", text: "Sale 50%" },
      {
        id: "v",
        type: "video",
        title: "Clip",
        url: "https://youtu.be/dQw4w9WgXcQ",
      },
      { id: "s", type: "shop", title: "Shop" },
    ]);
    expect(html).toContain(
      'href="https://shopee.vn/" data-block-id="l" target="_blank" rel="noopener noreferrer nofollow"',
    );
    for (const text of [
      "Card title",
      "Card body",
      "Sale 50%",
      "Clip",
      "Chưa có sản phẩm",
    ])
      expect(html).toContain(text);
    expect(html).toContain(
      'src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"',
    );
  });

  it("escapes user text and drops unsafe links and embeds", () => {
    const html = page([
      {
        id: "x",
        type: "link",
        text: "<script>alert(1)</script>",
        url: "javascript:alert(1)",
      },
      { id: "y", type: "card", text: "img", thumbnail: "javascript:alert(1)" },
      {
        id: "z",
        type: "video",
        title: "v",
        url: "https://evil.com/watch?v=dQw4w9WgXcQ",
      },
    ]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toContain("<iframe");
  });

  it("skips hidden blocks and shows only the page's own products", () => {
    const html = page(
      [
        { id: "h", type: "link", text: "Hidden link", hidden: true },
        { id: "s", type: "shop", title: "Shop" },
      ],
      {
        catalog: {
          products: [
            { id: "p1", title: "Shown product", url: "https://a.vn" },
            {
              id: "p2",
              title: "Hidden product",
              url: "https://b.vn",
              visible: false,
            },
          ],
          collections: [],
        },
      },
    );
    expect(html).not.toContain("Hidden link");
    expect(html).toContain("Shown product");
    expect(html).not.toContain("Hidden product");
  });

  it("uses the template's desktop layout with legacy profile data", () => {
    const config = (blocks: Block[]) => ({
      schemaVersion: 1,
      template: "video-first",
      profile: { title: "Son", about: "Desktop intro", socials: [] },
      blocks,
      layout: { hero: { blocks: blocks.map((b) => b.id) } },
    });
    const html = render(config([{ id: "v", type: "video", title: "Clip" }]));
    expect(html).toContain('data-desktop="split"');
    expect(html).not.toContain("Desktop intro");
    // An empty hero converts split to center (data-model.md "v1 → v2 conversion").
    expect(render(config([]))).toContain('data-desktop="center"');
  });

  // UI-02: the preview and the public page render this exact markup, through the same v1 → v2 read path.
  for (const [key, config] of starters())
    it(`matches the ${key} starter snapshot`, () => {
      expect(render(config)).toMatchSnapshot();
    });
});

describe("theme scale (V2-06)", () => {
  it("adds no variables for the defaults", () => {
    expect(themeScaleVars({})).toEqual({});
    expect(
      themeScaleVars({ fontSize: "md", spacing: "normal", width: "normal" }),
    ).toEqual({});
  });

  it("scales text, spacing and width through the design-token variables", () => {
    const html = page([], {
      theme: { fontSize: "lg", spacing: "compact", width: "wide" },
    });
    expect(html).toContain("--font-size-sm:0.91rem");
    expect(html).toContain("--spacing:0.2rem");
    expect(html).toContain("--container-md:32rem");
  });

  it("mirrors the font sizes in tokens.css", () => {
    const css = readFileSync("src/styles/tokens.css", "utf8");
    for (const [step, rem] of Object.entries(FONT_SIZES))
      expect(css).toMatch(new RegExp(`--font-size-${step}: ${rem}rem;`));
  });
});

describe("catalog categories (V2-31a)", () => {
  const XSS = "<img src=x onerror=alert(1)>";
  const shop = (products: object[], categories: object[]) =>
    pageViewFromConfig(
      {
        schemaVersion: 1,
        template: "classic",
        profile: { title: "Son Shop", socials: [] },
        blocks: [],
        catalog: { products, collections: [], categories },
      },
      "son-shop",
    );
  const site = shop(
    [
      {
        id: "p1",
        title: "Son kem",
        url: "https://shopee.vn/p1",
        affiliateUrl: "https://s.shopee.vn/aff1",
        image: "https://cf.shopee.vn/p1.jpg",
      },
      { id: "p2", title: "Son thỏi", url: "https://shopee.vn/p2" },
      {
        id: "p3",
        title: "Hidden product",
        url: "https://shopee.vn/p3",
        visible: false,
      },
    ],
    [
      {
        id: "c1",
        slug: "lam-dep",
        name: "Làm đẹp",
        items: ["p1", "p3"],
        children: [{ id: "s1", slug: "son", name: "Son môi", items: ["p2"] }],
      },
      { id: "c2", slug: "trong", name: "Trống", items: [] },
    ],
  );
  const view = (s: PageView, category: string, sub?: string) =>
    findCategory(catalogSite(s), category, sub) ?? undefined;
  const html = (s: PageView, v?: CategoryMatch) =>
    renderToStaticMarkup(<BioPage site={s} view={v} />);

  it("links the root page to each top-level category", () => {
    const root = html(site);
    expect(root).toContain('<nav aria-label="Danh mục"');
    expect(root).toContain('href="/son-shop/lam-dep"');
    expect(root).toContain('href="/son-shop/trong"');
    expect(root).not.toContain("/son-shop/lam-dep/son");
    expect(root).toMatchSnapshot();
  });

  it("renders a category with breadcrumbs, subcategories and its products", () => {
    const out = html(site, view(site, "lam-dep"));
    expect(out).toContain('<nav aria-label="Breadcrumb">');
    expect(out).toMatch(/<a [^>]*href="\/son-shop"[^>]*>Son Shop<\/a>/);
    expect(out).toContain(
      '<a aria-current="page" class="font-semibold" href="/son-shop/lam-dep">Làm đẹp</a>',
    );
    expect(out).toContain("Làm đẹp</h1>");
    expect(out).toContain('href="/son-shop/lam-dep/son"');
    // Own items first, then the subcategory's; the affiliate link wins over the store URL.
    expect(out.indexOf("Son kem")).toBeLessThan(out.indexOf("Son thỏi"));
    expect(out).toContain(
      'href="https://s.shopee.vn/aff1" data-block-id="p1" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(out).toContain('src="https://cf.shopee.vn/p1.jpg"');
    expect(out).not.toContain("Hidden product");
    expect(out).toMatchSnapshot();
  });

  it("renders a subcategory with the full breadcrumb trail", () => {
    const out = html(site, view(site, "lam-dep", "son"));
    const crumbs = [...out.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].filter(
      ([, attrs]) => !attrs.includes("target="),
    );
    expect(
      crumbs
        .slice(-3)
        .map(([, attrs, text]) => [
          attrs.match(/href="([^"]*)"/)?.[1],
          attrs.includes('aria-current="page"'),
          text,
        ]),
    ).toEqual([
      ["/son-shop", false, "Son Shop"],
      ["/son-shop/lam-dep", false, "Làm đẹp"],
      ["/son-shop/lam-dep/son", true, "Son môi"],
    ]);
    expect(out).toContain("Son môi</h1>");
    expect(out).not.toContain('aria-label="Danh mục con"');
    expect(out).toContain("Son thỏi");
    expect(out).not.toContain("Son kem");
    expect(out).toMatchSnapshot();
  });

  it("shows an empty state for a category without products", () => {
    expect(html(site, view(site, "trong"))).toContain("Chưa có sản phẩm");
  });

  it("escapes category and product names", () => {
    const evil = shop(
      [{ id: "p1", title: XSS, url: "https://shopee.vn/p1" }],
      [
        {
          id: "c1",
          slug: "x",
          name: XSS,
          items: ["p1"],
          children: [{ id: "s1", slug: "y", name: XSS, items: ["p1"] }],
        },
      ],
    );
    for (const out of [
      html(evil),
      html(evil, view(evil, "x")),
      html(evil, view(evil, "x", "y")),
    ]) {
      expect(out).not.toContain("<img src=x");
      expect(out).toContain("&lt;img src=x onerror=alert(1)&gt;");
    }
  });

  it("drops unsafe product images and links, even when the schema was bypassed", () => {
    const unsafe = shop(
      [
        {
          id: "p1",
          title: "Bad",
          url: "https://shopee.vn/p1",
          image: "javascript:alert(1)",
        },
      ],
      [{ id: "c1", slug: "x", name: "X", items: ["p1"] }],
    );
    unsafe.catalog!.products[0].affiliateUrl = "javascript:alert(1)";
    const out = html(unsafe, view(unsafe, "x"));
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toContain("<img");
    expect(out).toContain("Bad");
  });
});

describe("Classic cards look", () => {
  const XSS = "<img src=x onerror=alert(1)>";
  const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;";
  const products = (list: object[]) => ({
    catalog: { products: list, collections: [] },
  });
  const tiles = (list: object[]) =>
    page([{ id: "s", type: "shop", title: "Merch" }], products(list));

  it("formats prices with a fixed locale per currency", () => {
    const html = tiles([
      {
        id: "p1",
        title: "A",
        url: "https://a.vn",
        price: 1250000,
        currency: "VND",
      },
      {
        id: "p2",
        title: "B",
        url: "https://b.vn",
        price: 19.9,
        currency: "USD",
      },
      { id: "p3", title: "C", url: "https://c.vn", price: 5, currency: "US$" },
      { id: "p4", title: "D", url: "https://d.vn", price: "Liên hệ" },
      { id: "p5", title: "E", url: "https://e.vn" },
    ]);
    const price = (id: string) =>
      html
        .match(new RegExp(`data-block-id="${id}".*?</a>`))![0]
        .match(/<span class="text-2xl">([^<]*)<\/span>/)?.[1];
    expect(price("p1")).toBe("1.250.000 ₫");
    expect(price("p2")).toBe("$19.90");
    expect(price("p3")).toBe("5 US$");
    expect(price("p4")).toBe("Liên hệ");
    expect(price("p5")).toBeUndefined();
  });

  it("links the shop card's “Xem tất cả” only for a safe URL", () => {
    const shop = (viewAll: string) =>
      page([{ id: "s", type: "shop", title: "Merch", viewAll }]);
    const safe = shop("https://shop.vn/all");
    expect(safe).toContain(
      'href="https://shop.vn/all" data-block-id="s" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(safe).toContain("Xem tất cả");
    const unsafe = shop("javascript:alert(1)");
    expect(unsafe).not.toContain("Xem tất cả");
    expect(unsafe).not.toMatch(/javascript:/i);
  });

  it("renders subscribe as a link to the owner's form, never an email input", () => {
    const sub = (block: Partial<Block>, template = "classic") =>
      render({
        schemaVersion: 1,
        template,
        profile: { title: "Son", socials: [] },
        blocks: [
          { id: "m", type: "subscribe", title: "Mailing List", ...block },
        ],
        layout: { footer: { blocks: ["m"] } },
      });
    const html = sub({ url: "https://forms.gle/abc", text: "Nhận tin" });
    expect(html).toContain(
      'href="https://forms.gle/abc" data-block-id="m" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(html).toContain("Nhận tin</a>");
    expect(html).not.toContain("<input");
    // Unsafe or missing URL: the button stays, but as no link.
    const bad = sub({ url: "javascript:alert(1)" });
    expect(bad).not.toMatch(/javascript:/i);
    expect(bad).not.toMatch(/<a [^>]*data-block-id="m"/);
    expect(bad).toContain("Đăng ký</div>");
    // Other templates render it too, in the plainer default look.
    const other = sub({ url: "https://forms.gle/abc" }, "video-first");
    expect(other).toContain("Mailing List");
    expect(other).toContain('href="https://forms.gle/abc" data-block-id="m"');
    expect(other).not.toContain('id="b-m"');
  });

  it("points the bottom bar only at sections that exist", () => {
    const bar = (html: string) =>
      html.match(/<nav aria-label="Điều hướng trang".*?<\/nav>/)?.[0];
    expect(bar(page([{ id: "l", type: "link", text: "x" }]))).toBeUndefined();

    const html = render({
      schemaVersion: 1,
      template: "classic",
      profile: { title: "Son", socials: [] },
      blocks: [
        { id: "shop 1", type: "shop", title: "Merch" },
        { id: "shop-2", type: "shop", title: "More" },
        { id: "mail", type: "subscribe", navLabel: "Bản tin" },
      ],
      layout: {
        main: { blocks: ["shop 1", "shop-2"] },
        footer: { blocks: ["mail"] },
      },
    });
    expect(html).toContain('id="top"');
    expect(html).toContain('id="b-shop%201"');
    expect(html).toContain('id="b-mail"');
    expect(
      [...bar(html)!.matchAll(/href="([^"]*)" aria-label="([^"]*)"/g)].map(
        ([, href, label]) => [href, label],
      ),
    ).toEqual([
      ["#top", "Trang chủ"],
      ["#b-shop%201", "Cửa hàng"],
      ["#b-mail", "Bản tin"],
    ]);
    expect(html.indexOf("</nav>")).toBeLessThan(
      html.indexOf("Smart Link-in-Bio"),
    );

    const mailOnly = page([{ id: "m", type: "subscribe" }], {
      layout: { footer: { blocks: ["m"] } },
    });
    expect(bar(mailOnly)).toContain('href="#b-m" aria-label="Đăng ký"');
    expect(bar(mailOnly)).not.toContain("Cửa hàng");
  });

  it("labels social icon links with the network name", () => {
    const html = page([], {
      profile: {
        title: "Son",
        socials: [
          { type: "instagram", url: "https://instagram.com/son" },
          { type: "twitter", url: "https://x.com/son" },
          { type: "website", url: "https://son.vn" },
          { type: "constructor", url: "https://odd.vn" },
          { type: "zalo", url: "javascript:alert(1)" },
        ],
      },
    });
    expect(
      [
        ...html.matchAll(
          /data-block-id="social-[^"]*"[^>]*aria-label="([^"]*)"/g,
        ),
      ].map(([, label]) => label),
    ).toEqual(["Instagram", "X", "Website", "constructor"]);
    expect(html).toContain(
      'href="https://instagram.com/son" data-block-id="social-instagram" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(html).not.toMatch(/javascript:/i);
  });

  it("escapes nav labels, subscribe text and product names and prices", () => {
    const html = page(
      [
        { id: "s", type: "shop", title: XSS, navLabel: XSS },
        { id: "m", type: "subscribe", title: XSS, subtext: XSS, text: XSS },
      ],
      {
        layout: { main: { blocks: ["s"] }, footer: { blocks: ["m"] } },
        ...products([
          { id: "p1", title: XSS, url: "https://a.vn", price: XSS },
        ]),
      },
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain(`aria-label="${ESCAPED}"`);
    expect(html.split(ESCAPED).length - 1).toBeGreaterThanOrEqual(6);
  });
});

describe("shop areas per category", () => {
  const product = (id: string, extra: object = {}) => ({
    id,
    title: `Product ${id}`,
    url: `https://shopee.vn/${id}`,
    ...extra,
  });
  const q = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"];
  const catalog = {
    products: [
      ...["p1", "p2", "p3", "p9", ...q].map((id) => product(id)),
      product("ph", { visible: false }),
      product("p10", { visible: false }),
    ],
    collections: [],
    categories: [
      {
        id: "c1",
        slug: "lam-dep",
        name: "Làm đẹp",
        items: ["p1", "p2"],
        children: [{ id: "s1", slug: "son", name: "Son", items: ["p1", "p3"] }],
      },
      { id: "c2", slug: "nhieu", name: "Nhiều", items: q },
      { id: "c3", slug: "trong", name: "Trống", items: ["ph"] },
      { id: "c4", slug: "chung", name: "Đồ chung", items: ["p2"] },
    ],
  };
  const render = (
    blocks: Block[],
    cat: object = catalog,
    template = "classic",
  ) =>
    renderToStaticMarkup(
      <BioPage
        site={pageViewFromConfig(
          {
            schemaVersion: 1,
            template,
            profile: { title: "Son", socials: [] },
            blocks,
            layout: { main: { blocks: blocks.map((b) => b.id) } },
            catalog: cat,
          },
          "son-shop",
        )}
      />,
    );
  const shop = (extra: Partial<Block> = {}) => [
    { id: "s", type: "shop", title: "Merch", ...extra },
  ];
  const sections = (html: string) =>
    (html.match(/<section.*?<\/section>/g) ?? []).map((s) => ({
      title: s.match(/<h2[^>]*>([^<]*)<\/h2>/)?.[1],
      products: [...s.matchAll(/data-block-id="([^"]*)"/g)]
        .map(([, id]) => id)
        .filter((id) => id !== "s"),
    }));

  it("renders one area per category in category order, then the uncategorized rest", () => {
    expect(sections(render(shop()))).toEqual([
      // p1 is in the category and its subcategory: listed once.
      { title: "Làm đẹp", products: ["p1", "p2", "p3"] },
      // Capped at 6; the empty (hidden-only) category is skipped.
      { title: "Nhiều", products: q.slice(0, 6) },
      // p2 is in two categories: shown in both areas.
      { title: "Đồ chung", products: ["p2"] },
      // Only visible products outside every category; no cap.
      { title: "Merch", products: ["p9"] },
    ]);
  });

  it.each(["classic", "shop-grid"])(
    "fills the %s product image frame",
    (template) => {
      const html = render(
        shop(),
        {
          ...catalog,
          categories: [],
          products: [
            product("p1", { image: "https://example.com/product.png" }),
          ],
        },
        template,
      );
      const image = html.match(
        /<img[^>]*src="https:\/\/example\.com\/product\.png"[^>]*>/,
      )?.[0];
      expect(image).toContain("object-cover");
      expect(image).not.toMatch(/\bp-\d/);
    },
  );

  it("titles the rest section with a fallback and drops it when everything is categorized", () => {
    expect(sections(render(shop({ title: "" }))).at(-1)?.title).toBe(
      "Sản phẩm khác",
    );
    const all = {
      ...catalog,
      products: catalog.products.filter((p) => p.id !== "p9"),
    };
    expect(sections(render(shop(), all)).map((s) => s.title)).toEqual([
      "Làm đẹp",
      "Nhiều",
      "Đồ chung",
    ]);
  });

  it("links each area to its category page inside the site", () => {
    const html = render(shop({ viewAll: "https://shop.vn/all" }));
    const link = html.match(/<a [^>]*href="\/son-shop\/lam-dep"[^>]*>/)?.[0];
    expect(link).toBeDefined();
    expect(link).not.toContain("target=");
    expect(link).not.toContain("data-block-id");
    expect(link).toContain('aria-label="Xem tất cả Làm đẹp"');
    expect(html).toContain('href="/son-shop/nhieu"');
    expect(html).toContain('href="/son-shop/chung"');
    expect(html).not.toContain('href="/son-shop/trong"');
    // The rest section keeps the owner's external link.
    expect(html).toContain(
      'href="https://shop.vn/all" data-block-id="s" target="_blank" rel="noopener noreferrer nofollow"',
    );
    // The bottom bar's anchor wraps all areas.
    expect(html).toMatch(/<div id="b-s" class="[^"]*"><section/);
    expect(html).toContain('href="#b-s"');
  });

  it("uses the same areas with plain styling in the default look", () => {
    const html = render(shop(), catalog, "shop-grid");
    expect(sections(html).map((s) => s.title)).toEqual([
      "Làm đẹp",
      "Nhiều",
      "Đồ chung",
      "Merch",
    ]);
    expect(html).toMatch(
      /<a [^>]*href="\/son-shop\/lam-dep"[^>]*>Xem tất cả<\/a>/,
    );
    expect(html).not.toContain('id="b-s"');
  });

  it("hides the category chips only when a shop block is grouped", () => {
    const chips = '<nav aria-label="Danh mục"';
    expect(render(shop())).not.toContain(chips);
    expect(render([])).toContain(chips);
    // Categories without visible products: today's single shop area, chips stay.
    const hiddenOnly = {
      ...catalog,
      categories: [catalog.categories[2]],
    };
    const ungrouped = render(shop(), hiddenOnly);
    expect(ungrouped).toContain(chips);
    expect(sections(ungrouped)).toHaveLength(1);
  });

  it("escapes category names in area headers", () => {
    const XSS = "<img src=x onerror=alert(1)>";
    const html = render(shop(), {
      ...catalog,
      categories: [{ ...catalog.categories[0], name: XSS }],
    });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;</h2>");
    expect(html).toContain(
      'aria-label="Xem tất cả &lt;img src=x onerror=alert(1)&gt;"',
    );
  });
});

describe("Bento look", () => {
  const bento = (blocks: Block[], layout: object, extra: object = {}) =>
    render({
      schemaVersion: 1,
      template: "bento",
      profile: { title: "Son", socials: [] },
      blocks,
      layout,
      ...extra,
    });
  const card = (id: string, extra: object = {}) => ({
    id,
    type: "card",
    text: `Tile ${id}`,
    url: `https://example.com/${id}`,
    ...extra,
  });
  /** Markup of the link a block renders, from its opening tag to its closing </a>. */
  const linkOf = (html: string, id: string) =>
    html.match(new RegExp(`<a [^>]*data-block-id="${id}".*?</a>`))?.[0];

  it("cycles the tile tones by card index, skipping other blocks", () => {
    const ids = ["c0", "c1", "c2", "c3", "c4"];
    const html = bento(
      [...ids.map((id) => card(id)), { id: "l", type: "link", text: "x" }],
      { main: { blocks: ["c0", "c1", "l", "c2", "c3", "c4"] } },
    );
    const tone = (id: string) =>
      html.match(new RegExp(`data-block-id="${id}"[^>]*class="([^"]*)"`))![1];
    expect(tone("c0")).toContain("from-(--bio-ink)");
    expect(tone("c1")).toContain("bg-(--bio-ink) text-(--bio-on-ink)");
    expect(tone("c2")).toContain("from-(--bio-accent)");
    expect(tone("c2")).toContain("text-(--bio-on-accent)");
    expect(tone("c3")).toContain("bg-(--bio-surface)");
    expect(tone("c4")).toContain("from-(--bio-ink)");
  });

  it("renders the hero block as the featured accent row", () => {
    const html = bento(
      [{ id: "h", type: "link", text: "Featured", url: "https://a.vn" }],
      { hero: { blocks: ["h"] } },
    );
    const hero = html.match(/<div data-layout="stack".*?<\/a><\/div>/)![0];
    expect(hero).toContain("from-(--bio-accent)");
    expect(hero).toContain('<strong class="font-bold">Featured</strong>');
    expect(hero).toContain("lucide-chevron-right");
    // Light accents get dark text on the accent.
    expect(html).toContain("--bio-on-accent:#ffffff");
    expect(bento([], {}, { theme: { accent: "#F7E27A" } })).toContain(
      "--bio-on-accent:#282828",
    );
  });

  it("picks the icon from the thumbnail, then the link's network, then the block type", () => {
    const html = bento(
      [
        card("yt", { url: "https://m.youtube.com/watch?v=abc" }),
        card("thumb", {
          url: "https://youtu.be/abc",
          thumbnail: "https://img.vn/a.png",
        }),
        card("zl", { url: "https://zalo.me/123" }),
        card("plain", { thumbnail: "javascript:alert(1)" }),
        { id: "l", type: "link", text: "Site", url: "https://son.vn" },
        { id: "odd", type: "link", text: "Odd", url: "/constructor" },
      ],
      { main: { blocks: ["yt", "thumb", "zl", "plain", "l", "odd"] } },
    );
    const youtube = "m10 15 5-3-5-3z";
    expect(linkOf(html, "yt")).toContain(youtube);
    expect(linkOf(html, "thumb")).toContain(
      '<img alt="" src="https://img.vn/a.png" class="size-full object-cover"/>',
    );
    expect(linkOf(html, "thumb")).not.toContain(youtube);
    expect(linkOf(html, "zl")).toContain("M9 8.5h6l-6 5h6");
    expect(linkOf(html, "plain")).toContain("lucide-sparkles");
    expect(linkOf(html, "l")).toContain("lucide-link-2");
    expect(linkOf(html, "odd")).toContain("lucide-link-2");
    expect(html).not.toMatch(/javascript:/i);
  });

  it("makes link and subscribe rows one link each, with no input", () => {
    const html = bento(
      [
        { id: "l", type: "link", text: "Website", url: "https://son.vn" },
        {
          id: "m",
          type: "subscribe",
          title: "Join My Newsletter",
          subtext: "Weekly",
          text: "Đăng ký",
          url: "https://forms.gle/abc",
        },
      ],
      { footer: { blocks: ["l", "m"] } },
    );
    for (const id of ["l", "m"]) {
      const row = linkOf(html, id)!;
      expect(row).toContain("col-span-full");
      expect(row.match(/<a /g)).toHaveLength(1);
    }
    expect(linkOf(html, "m")).toContain(
      'href="https://forms.gle/abc" data-block-id="m" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(linkOf(html, "m")).toContain("Join My Newsletter");
    expect(linkOf(html, "m")).toContain("lucide-mail");
    expect(html).not.toContain("<input");
  });

  it("shows the banner pill only for a safe URL", () => {
    const banner = (url: string) =>
      bento(
        [{ id: "b", type: "banner", text: "Ebook", subtext: "Free", url }],
        { footer: { blocks: ["b"] } },
      );
    const safe = linkOf(banner("https://a.vn/free"), "b")!;
    expect(safe).toContain("Xem ngay");
    expect(safe).toContain("from-(--bio-ink)");
    expect(safe.match(/<a /g)).toHaveLength(1);
    const unsafe = banner("javascript:alert(1)");
    expect(unsafe).not.toMatch(/javascript:/i);
    expect(unsafe).not.toContain("Xem ngay");
    expect(unsafe).not.toContain('data-block-id="b"');
  });

  it("uses only a valid #rrggbb ink", () => {
    expect(bento([], {}, { theme: { ink: "#112233" } })).toContain(
      "--bio-ink:#112233",
    );
    const bad = bento([], {}, { theme: { ink: "red;background:url(x)" } });
    expect(bad).toContain("--bio-ink:#0F3D4C"); // the template default
    expect(bad).not.toContain("url(x)");
  });

  it("puts dark text on a light ink", () => {
    expect(bento([], {})).toContain("--bio-on-ink:#ffffff");
    expect(bento([], {}, { theme: { ink: "#EAF4F7" } })).toContain(
      "--bio-on-ink:#282828",
    );
  });

  it("draws hidden decorative shapes and no Classic bottom bar", () => {
    const html = bento(
      [
        { id: "s", type: "shop", title: "Shop" },
        { id: "m", type: "subscribe", url: "https://forms.gle/abc" },
      ],
      { main: { blocks: ["s", "m"] } },
    );
    expect(html).toMatch(
      /<div aria-hidden="true" class="pointer-events-none absolute[^"]*"><span/,
    );
    expect(html).toContain("overflow-x-clip");
    expect(html).not.toContain("Điều hướng trang");
    expect(html).not.toContain('id="top"');
    expect(html).not.toContain('id="b-');
    expect(html).toContain("© Son</p>");
    // The shop reuses the cards-look area.
    expect(html).toContain("rounded-[calc(var(--bio-radius)+4px)]");
  });

  it("renders category pages with the bento variables and the tile grid", () => {
    const site = pageViewFromConfig(
      {
        schemaVersion: 1,
        template: "bento",
        profile: { title: "Son", socials: [] },
        blocks: [],
        catalog: {
          products: [{ id: "p1", title: "Ebook", url: "https://a.vn" }],
          collections: [],
          categories: [{ id: "c1", slug: "sach", name: "Sách", items: ["p1"] }],
        },
      },
      "son-shop",
    );
    const html = renderToStaticMarkup(
      <BioPage site={site} view={findCategory(catalogSite(site), "sach")!} />,
    );
    expect(html).toContain("--bio-ink:#0F3D4C");
    expect(html).toContain("--bio-frame:");
    expect(html).toContain("bg-(--bio-frame)");
    expect(html).toContain("Ebook");
  });

  it("escapes user text in tiles, rows, the hero, the banner and the footer", () => {
    const XSS = "<img src=x onerror=alert(1)>";
    const html = bento(
      [
        { id: "h", type: "card", text: XSS, subtext: XSS },
        card("c", { text: XSS, subtext: XSS }),
        { id: "l", type: "link", text: XSS, subtext: XSS },
        { id: "b", type: "banner", text: XSS, subtext: XSS },
      ],
      {
        hero: { blocks: ["h"] },
        main: { blocks: ["c", "l"] },
        footer: { blocks: ["b"] },
      },
      { profile: { title: XSS, subtitle: XSS, socials: [] } },
    );
    expect(html).not.toContain("<img src=x");
    expect(html.split("&lt;img src=x onerror=alert(1)&gt;").length - 1).toBe(
      11,
    );
  });
});
