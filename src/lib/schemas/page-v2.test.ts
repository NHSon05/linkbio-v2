import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { templates } from "@/templates";
import {
  PageConfigV2Schema,
  resolveStyle,
  STYLES,
  type PageConfigV2,
} from "./page-v2";
import { PageConfigSchema, REGIONS, regionBlocks, type Site } from "./site";
import { toV2 } from "./to-v2";

const DRAWN = ["link", "card", "banner", "video", "shop", "subscribe"];

/** Ids v1 shows today, in order (the v1 renderer's own functions are the oracle). */
function v1Visible(config: unknown) {
  const site = { ...PageConfigSchema.parse(config), slug: "x" } as Site;
  const tpl = templates[site.template] ?? templates.classic;
  return REGIONS.flatMap((n) => regionBlocks(site, tpl, n))
    .filter((b) => DRAWN.includes(b.type))
    .map((b) => b.id);
}
const visibleIds = (v2: PageConfigV2) =>
  v2.elements
    .filter((e) => e.visible && !e.id.startsWith("el-"))
    .map((e) => e.id);

const migrations = readdirSync("supabase/migrations")
  .sort()
  .map((f) => ({ f, sql: readFileSync(`supabase/migrations/${f}`, "utf8") }));
const starterJson = (sql: string) =>
  [...sql.matchAll(/'(\{.*?\})'::jsonb/g)]
    .map((m) => {
      try {
        return JSON.parse(m[1].replaceAll("''", "'"));
      } catch {
        return null;
      }
    })
    .filter((c) => c?.schemaVersion != null && c.profile);

// Latest v1 starter per template, the way site.test.ts reads them.
const v1Starters = new Map<string, unknown>();
const v2Starters = new Map<string, unknown>();
for (const { sql } of migrations)
  for (const c of starterJson(sql))
    if (c.schemaVersion === 2) v2Starters.set(c.presetId, c);
    else v1Starters.set(c.template, c);

const block = (id: string, type: string, extra = {}) => ({
  id,
  type,
  text: id,
  url: "https://example.com/" + id,
  ...extra,
});
/** Every v1 block type in every region, with ranking fields, hidden blocks and unknown types. */
const everything = (template: string) => ({
  template,
  profile: { title: "T", socials: [] },
  layout: {
    hero: { blocks: ["h-video", "h-banner", "h-hero", "h-link", "h-card"] },
    main: {
      blocks: [
        "m-link",
        "m-card",
        "m-pinned",
        "m-hidden",
        "m-scored",
        "m-carousel",
        "m-shop",
        "m-video",
        "m-sub",
        "m-weird",
      ],
    },
    footer: { blocks: ["f-link", "f-sub", "f-card"] },
  },
  blocks: [
    block("h-video", "video"),
    block("h-banner", "banner"),
    block("h-hero", "hero-video"),
    block("h-link", "link"),
    block("h-card", "card"),
    block("m-link", "link"),
    block("m-card", "card"),
    block("m-pinned", "card", { pinned: true }),
    block("m-hidden", "link", { hidden: true }),
    block("m-scored", "link", { score: 9 }),
    block("m-carousel", "carousel", { items: [{ text: "a" }] }),
    block("m-shop", "shop", { title: "Shop" }),
    block("m-video", "video"),
    block("m-sub", "subscribe"),
    block("m-weird", "poll", { question: "?" }),
    block("f-link", "link"),
    block("f-sub", "subscribe"),
    block("f-card", "card"),
    block("orphan", "link"),
  ],
});

describe("toV2: v1 conversion (V2-53)", () => {
  it("finds the v1 starters", () => {
    expect([...v1Starters.keys()].sort()).toEqual(
      Object.keys(templates).sort(),
    );
  });

  for (const [key, config] of v1Starters)
    it(`converts the ${key} starter keeping ids and visible order`, () => {
      const v2 = toV2(config);
      const ids = v2.elements.map((e) => e.id);
      for (const b of (config as { blocks: { id: string }[] }).blocks)
        expect(ids).toContain(b.id);
      expect(visibleIds(v2)).toEqual(v1Visible(config));
      expect(v2.elements.slice(0, 2).map((e) => e.type)).toEqual([
        "profile",
        "social-links",
      ]);
    });

  for (const id of Object.keys(templates))
    it(`converts every block type under the ${id} template`, () => {
      const config = everything(id);
      const v2 = toV2(config);
      expect(visibleIds(v2)).toEqual(v1Visible(config));
      const ids = v2.elements.map((e) => e.id);
      for (const b of config.blocks) expect(ids).toContain(b.id);
      expect(new Set(ids).size).toBe(ids.length);
      // Ranking is applied once: pinned first, then score, then the rest.
      const main = config.layout.main.blocks;
      const order = ids.filter((i) => main.includes(i));
      expect(order[0]).toBe("m-pinned");
      expect(ids.at(-1)).toBe("orphan");
      expect(v2.elements.at(-1)!.visible).toBe(false);
    });

  it("maps templates to presets, styles and desktop modes (§11a.5)", () => {
    const of = (template?: string, hero: string[] = ["b"]) =>
      toV2({
        template,
        profile: { title: "T" },
        layout: { hero: { blocks: hero } },
        blocks: [{ id: "b", type: "video", url: "" }],
      });
    expect(of("classic")).toMatchObject({
      presetId: "classic",
      styleId: "light",
      style: {},
      desktop: { mode: "center", columns: 2 },
    });
    expect(of("video-first")).toMatchObject({
      presetId: "video-led",
      styleId: "dark",
      style: {},
      desktop: { mode: "split", columns: 2 },
    });
    expect(of("video-first", []).desktop.mode).toBe("center");
    expect(of("shop-grid")).toMatchObject({
      presetId: "shop-grid",
      styleId: "light",
      style: {
        accent: "#E6CA9A",
        radius: 20,
        button: "rounded",
        look: "default",
      },
      desktop: { mode: "grid", columns: 3 },
    });
    expect(of("bento")).toMatchObject({
      presetId: "bento",
      styleId: "bento",
      style: {},
      desktop: { mode: "center", columns: 2 },
    });
    for (const t of [
      "fanpage-abc",
      "tech-review",
      "tiktok-beauty",
      "nope",
      undefined,
    ])
      expect(of(t)).toMatchObject({
        presetId: "classic",
        styleId: "light",
        style: {},
        desktop: { mode: "center", columns: 2 },
      });
  });

  it("matches STYLES to the source templates' themeDefaults and look", () => {
    for (const [styleId, source] of [
      ["light", "classic"],
      ["dark", "video-first"],
      ["bento", "bento"],
    ] as const) {
      // The button style and shadow are v2-only fields (no v1 theme counterpart).
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { name, buttonStyle, buttonShadow, ...tokens } = STYLES[styleId];
      const t = templates[source];
      expect(tokens).toEqual({ ...t.themeDefaults, look: t.look });
    }
  });

  it("keeps valid theme overrides and drops invalid ones", () => {
    const v2 = toV2({
      template: "shop-grid",
      theme: {
        bg: "#101010",
        accent: "red",
        font: "Comic Sans",
        radius: "12",
        fontSize: "lg",
        ink: "",
      },
      profile: { title: "T" },
    });
    expect(v2.style).toEqual({
      bg: "#101010",
      accent: "#E6CA9A",
      radius: 12,
      button: "rounded",
      look: "default",
      fontSize: "lg",
    });
    expect(resolveStyle(v2)).toMatchObject({
      bg: "#101010",
      accent: "#E6CA9A",
      font: "Sora",
      radius: 12,
      look: "default",
      fontSize: "lg",
    });
  });

  it("keeps unknown block types as hidden legacy elements", () => {
    const original = { id: "p1", type: "poll", question: "?", options: [1, 2] };
    const v2 = toV2({
      profile: { title: "T" },
      layout: { main: { blocks: ["p1"] } },
      blocks: [original],
    });
    expect(v2.elements.find((e) => e.id === "p1")).toEqual({
      id: "p1",
      type: "legacy",
      props: { block: original },
      styles: {},
      visible: false,
    });
  });

  it("hides blocks the v1 renderer doesn't draw but keeps their content", () => {
    const v2 = toV2({
      profile: { title: "T" },
      blocks: [
        { id: "c", type: "carousel", title: "C", items: [{ text: "a" }] },
        { id: "e", type: "events", items: [{ text: "x" }] },
        { id: "r", type: "release", text: "R" },
      ],
    });
    expect(v2.elements.slice(2)).toEqual([
      {
        id: "c",
        type: "carousel",
        props: { title: "C", items: [{ text: "a" }] },
        styles: { layout: "list" },
        visible: false,
      },
      {
        id: "e",
        type: "carousel",
        props: { items: [{ text: "x" }] },
        styles: { layout: "list" },
        visible: false,
      },
      {
        id: "r",
        type: "card",
        props: { text: "R" },
        styles: { layout: "list" },
        visible: false,
      },
    ]);
  });

  it("sets layouts from region variants and marks the Bento hero featured", () => {
    const v2 = toV2({
      template: "bento",
      profile: { title: "T" },
      layout: {
        hero: { blocks: ["h"] },
        main: { blocks: ["m"], variant: "list" },
        footer: { blocks: ["f"] },
      },
      blocks: [
        { id: "h", type: "link", text: "H" },
        { id: "m", type: "card", text: "M" },
        { id: "f", type: "link", text: "F" },
      ],
    });
    const [h, m, f] = v2.elements.slice(2);
    expect(h).toMatchObject({
      styles: { layout: "stack" },
      props: { featured: true },
    });
    expect(m).toMatchObject({ styles: { layout: "list" } });
    expect(m.props).not.toHaveProperty("featured");
    expect(f).toMatchObject({ styles: { layout: "stack" } });
    const slide = toV2({
      template: "video-first",
      profile: { title: "T" },
      blocks: [{ id: "a", type: "card" }],
    });
    expect(slide.elements[2].styles).toEqual({ layout: "slide" });
  });

  it("inserts the catalog element after main only when v1 shows category chips", () => {
    const catalog = {
      products: [{ id: "p", url: "https://e.com", title: "P" }],
      collections: [],
      categories: [
        { id: "c", slug: "c", name: "C", items: ["p"], children: [] },
      ],
    };
    const page = (blocks: { id: string; type: string }[]) =>
      toV2({
        profile: { title: "T" },
        layout: {
          main: { blocks: blocks.map((b) => b.id) },
          footer: { blocks: ["f"] },
        },
        blocks: [...blocks, { id: "f", type: "link" }],
        catalog,
      }).elements.map((e) => e.id);
    expect(page([{ id: "a", type: "link" }])).toEqual([
      "el-profile",
      "el-socials",
      "a",
      "el-catalog",
      "f",
    ]);
    // A shop block grouped by category replaces the chips.
    expect(page([{ id: "s", type: "shop" }])).not.toContain("el-catalog");
  });

  it("makes ids unique without renaming v1 ids", () => {
    const v2 = toV2({
      profile: { title: "T" },
      layout: { main: { blocks: ["el-profile", "a", "a"] } },
      blocks: [
        { id: "el-profile", type: "link" },
        { id: "a", type: "link" },
      ],
    });
    expect(v2.elements.map((e) => e.id)).toEqual([
      "el-profile-2",
      "el-socials",
      "el-profile",
      "a",
      "a-2",
    ]);
  });

  it("empties unsafe v1 links instead of failing the page", () => {
    const v2 = toV2({
      profile: {
        title: "T",
        avatar: "javascript:alert(1)",
        socials: [{ type: "x", url: "data:text/html,x" }],
      },
      blocks: [{ id: "a", type: "link", url: "javascript:alert(1)" }],
    });
    expect(v2.profile.avatar).toBe("");
    expect(v2.profile.socials[0].url).toBe("");
    expect(v2.elements[2]).toMatchObject({
      type: "button",
      props: { url: "" },
      visible: true,
    });
  });

  it("is idempotent on v2 input", () => {
    for (const config of [...v1Starters.values(), everything("bento")]) {
      const once = toV2(config);
      expect(toV2(once)).toEqual(once);
      expect(toV2(JSON.parse(JSON.stringify(once)))).toEqual(once);
    }
  });
});

describe("PageConfigV2Schema", () => {
  const base = () => toV2(v1Starters.get("classic"));
  const reject = (patch: (c: PageConfigV2) => unknown) =>
    expect(PageConfigV2Schema.safeParse(patch(base())).success).toBe(false);

  it("accepts converted starters", () => {
    expect(PageConfigV2Schema.safeParse(base()).success).toBe(true);
  });

  it("rejects invalid colours, fonts, radius and unknown style keys", () => {
    for (const style of [
      { bg: "red" },
      { accent: "#fff" },
      { bg: "#000000;color:red" },
      { font: "Comic Sans" },
      { radius: 41 },
      { radius: 2.5 },
      { css: "x" },
    ])
      reject((c) => ({ ...c, style }));
    reject((c) => ({ ...c, styleId: "neon" }));
    reject((c) => ({
      ...c,
      elements: [{ id: "x", type: "text", styles: { bg: "blue" } }],
    }));
    reject((c) => ({
      ...c,
      elements: [{ id: "x", type: "text", styles: { layout: "masonry" } }],
    }));
  });

  it("rejects javascript:, data: and other non-http URLs", () => {
    for (const url of [
      "javascript:alert(1)",
      " JavaScript:alert(1)",
      "data:text/html,<script>",
      "//evil.example",
      "ftp://x",
    ]) {
      reject((c) => ({
        ...c,
        elements: [{ id: "x", type: "button", props: { url } }],
      }));
      reject((c) => ({ ...c, profile: { ...c.profile, avatar: url } }));
    }
    expect(
      PageConfigV2Schema.safeParse({
        ...base(),
        elements: [
          { id: "x", type: "button", props: { url: "https://ok.example/a" } },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects unknown element types, unknown props and HTML fields", () => {
    reject((c) => ({ ...c, elements: [{ id: "x", type: "html", props: {} }] }));
    reject((c) => ({
      ...c,
      elements: [{ id: "x", type: "text", props: { html: "<b>" } }],
    }));
    reject((c) => ({
      ...c,
      elements: [{ id: "x", type: "text", className: "x" }],
    }));
    reject((c) => ({
      ...c,
      elements: [
        { id: "x", type: "legacy", props: { block: {} }, visible: true },
      ],
    }));
  });

  it("enforces the limits", () => {
    const many = (n: number, type = "divider") =>
      Array.from({ length: n }, (_, i) => ({ id: `e${i}`, type }));
    expect(
      PageConfigV2Schema.safeParse({ ...base(), elements: many(100) }).success,
    ).toBe(true);
    reject((c) => ({ ...c, elements: many(101) }));
    reject((c) => ({ ...c, elements: many(2, "profile") }));
    reject((c) => ({ ...c, elements: many(2, "catalog") }));
    reject((c) => ({ ...c, elements: [...many(1), ...many(1)] })); // duplicate id
    reject((c) => ({ ...c, elements: [{ id: "", type: "divider" }] }));
    reject((c) => ({
      ...c,
      elements: [{ id: "x".repeat(101), type: "divider" }],
    }));
    reject((c) => ({
      ...c,
      elements: [{ id: "t", type: "text", props: { text: "x".repeat(2001) } }],
    }));
    reject((c) => ({
      ...c,
      elements: [{ id: "b", type: "button", props: { text: "x".repeat(301) } }],
    }));
    reject((c) => ({
      ...c,
      elements: [
        {
          id: "c",
          type: "carousel",
          props: { items: Array.from({ length: 21 }, () => ({})) },
        },
      ],
    }));
    reject((c) => ({
      ...c,
      profile: {
        ...c.profile,
        socials: Array.from({ length: 21 }, () => ({ type: "x", url: "" })),
      },
    }));
    reject((c) => ({
      ...c,
      catalog: {
        products: Array.from({ length: 501 }, (_, i) => ({
          id: `p${i}`,
          url: "https://e.com",
          title: "P",
        })),
        collections: [],
        categories: [],
      },
    }));
    reject((c) => ({ ...c, desktop: { mode: "center", columns: 4 } }));
  });

  // V2-53 SQL (supabase/migrations/20261130090000_builder_v2.sql) adds v2 starters; validate them once they exist.
  it.skipIf(v2Starters.size === 0)(
    `validates the v2 starters in the migrations${v2Starters.size ? "" : " (skipped: no schemaVersion 2 starter in supabase/migrations yet)"}`,
    () => {
      for (const [key, config] of v2Starters) {
        const parsed = PageConfigV2Schema.safeParse(config);
        expect(parsed.error?.issues, key).toBeUndefined();
      }
    },
  );
});

describe("profile headerLayout (Thiết kế header)", () => {
  const page = (props: object) => ({
    schemaVersion: 2,
    presetId: "classic",
    styleId: "dark",
    profile: { title: "T" },
    elements: [{ id: "p", type: "profile", props }],
  });
  const layoutOf = (props: object) => {
    const el = PageConfigV2Schema.parse(page(props)).elements[0];
    return el.type === "profile" ? el.props.headerLayout : "not a profile";
  };

  it("accepts classic, hero, burst and cover", () => {
    for (const l of ["classic", "hero", "burst", "cover"] as const)
      expect(layoutOf({ headerLayout: l })).toBe(l);
  });

  it("rejects other values and extra props", () => {
    for (const props of [
      { headerLayout: "fancy" },
      { headerLayout: "" },
      { headerLayout: 1 },
      { headerLayout: "hero", css: "x" },
    ])
      expect(PageConfigV2Schema.safeParse(page(props)).success).toBe(false);
  });

  it("is absent (classic) for old drafts and v1 conversions", () => {
    expect(layoutOf({})).toBeUndefined();
    const v1 = toV2(
      PageConfigSchema.parse({
        template: "classic",
        profile: { title: "T", socials: [] },
        blocks: [],
      }),
    );
    const profile = v1.elements.find((e) => e.type === "profile");
    expect(profile && "headerLayout" in profile.props).toBe(false);
  });
});

describe("Linktree-style style fields", () => {
  const parse = (style: object) =>
    PageConfigV2Schema.safeParse({ ...toV2(v1Starters.get("classic")), style })
      .success;

  it("accepts valid values", () => {
    expect(
      parse({
        buttonStyle: "glass",
        buttonShadow: "hard",
        buttonText: "#000000",
        text: "#24151F",
        title: "#abcdef",
        titleFont: "Be Vietnam Pro",
      }),
    ).toBe(true);
    for (const buttonStyle of ["solid", "glass", "outline"])
      expect(parse({ buttonStyle })).toBe(true);
    for (const buttonShadow of ["none", "soft", "strong", "hard"])
      expect(parse({ buttonShadow })).toBe(true);
  });

  it("rejects anything else", () => {
    for (const style of [
      { buttonStyle: "neon" },
      { buttonShadow: "0 0 4px red" },
      ...["buttonText", "text", "title"].flatMap((k) =>
        ["red", "#fff", "url(x)", "#000000;color:red", ""].map((v) => ({
          [k]: v,
        })),
      ),
      { titleFont: "Comic Sans" },
      { titleFont: "sora" },
    ])
      expect(parse(style), JSON.stringify(style)).toBe(false);
  });

  it.each([
    ["light", "none"],
    ["dark", "none"],
    ["bento", "soft"],
    ["sage", "none"],
  ] as const)(
    "gives the %s style a solid button with %s shadow",
    (id, shadow) => {
      expect(STYLES[id]).toMatchObject({
        buttonStyle: "solid",
        buttonShadow: shadow,
      });
    },
  );
});

describe("style.wallpaper (Hình nền)", () => {
  const parse = (wallpaper: object) =>
    PageConfigV2Schema.safeParse({
      ...toV2(v1Starters.get("classic")),
      style: { wallpaper },
    }).success;

  it("accepts each type and its settings", () => {
    for (const type of [
      "fill",
      "gradient",
      "blur",
      "pattern",
      "image",
      "video",
    ])
      expect(parse({ type, noise: true }), type).toBe(true);
    expect(
      parse({ type: "gradient", preset: "sunset-sky", animate: true }),
    ).toBe(true);
    expect(parse({ type: "gradient", from: "#112233", to: "#AABBCC" })).toBe(
      true,
    );
    expect(parse({ type: "pattern", pattern: "zigzag" })).toBe(true);
    expect(
      parse({ type: "image", image: "https://cdn.example.com/a.jpg" }),
    ).toBe(true);
    expect(
      parse({ type: "video", video: "https://cdn.example.com/a.mp4" }),
    ).toBe(true);
  });

  it("rejects unknown keys and values, bad colours and unsafe URLs", () => {
    for (const w of [
      { type: "html" },
      {},
      { type: "fill", css: "background:red" },
      { type: "gradient", preset: "rainbow" },
      { type: "gradient", from: "red" },
      { type: "gradient", to: "#fff" },
      { type: "gradient", from: "#000000;color:red" },
      { type: "pattern", pattern: "url(x)" },
      { type: "image", image: "javascript:alert(1)" },
      { type: "video", video: "javascript:alert(1)" },
      { type: "image", image: "data:image/png;base64,AAAA" },
      { type: "fill", animate: "yes" },
    ])
      expect(parse(w), JSON.stringify(w)).toBe(false);
  });
});
