/** Rich v1 configs for the v1 → v2 render parity tests (V2-55): regions, ranking, max, allow, hidden, catalog. */
import { readdirSync, readFileSync } from "node:fs";

const catalog = {
  products: [
    { id: "p1", title: "One", url: "https://shopee.vn/p1" },
    {
      id: "p2",
      title: "Two",
      url: "https://shopee.vn/p2",
      affiliateUrl: "https://s.shopee.vn/a2",
    },
    { id: "p3", title: "Three", url: "https://shopee.vn/p3" },
    { id: "p4", title: "Hidden", url: "https://shopee.vn/p4", visible: false },
  ],
  collections: [],
  categories: [
    {
      id: "c1",
      slug: "lam-dep",
      name: "Làm đẹp",
      items: ["p1", "p4"],
      children: [{ id: "s1", slug: "son", name: "Son", items: ["p2"] }],
    },
    { id: "c2", slug: "trong", name: "Trống", items: [] },
  ],
};

const blocks = [
  { id: "h1", type: "banner", text: "Hero banner", url: "https://a.vn/h1" },
  { id: "h2", type: "link", text: "Hero link", url: "https://a.vn/h2" },
  {
    id: "h3",
    type: "video",
    title: "Hero video",
    url: "https://youtu.be/dQw4w9WgXcQ",
  },
  { id: "m1", type: "link", text: "Scored", url: "https://a.vn/m1", score: 1 },
  {
    id: "m2",
    type: "card",
    text: "Top score",
    url: "https://a.vn/m2",
    score: 5,
  },
  {
    id: "m3",
    type: "card",
    text: "Pinned",
    url: "https://a.vn/m3",
    pinned: true,
  },
  { id: "m4", type: "shop", title: "Shop", viewAll: "https://a.vn/all" },
  {
    id: "m5",
    type: "video",
    title: "Clip",
    url: "https://youtu.be/dQw4w9WgXcQ",
  },
  { id: "m6", type: "subscribe", title: "News", url: "https://forms.gle/x" },
  {
    id: "m7",
    type: "carousel",
    title: "Not drawn",
    items: [{ id: "i1", text: "x", url: "https://a.vn/i1" }],
  },
  {
    id: "m8",
    type: "card",
    text: "Hidden",
    url: "https://a.vn/m8",
    hidden: true,
  },
  {
    id: "m9",
    type: "banner",
    text: "Main banner",
    url: "https://a.vn/m9",
    publishedAt: "2026-01-01",
  },
  { id: "f1", type: "link", text: "Footer link", url: "https://a.vn/f1" },
  {
    id: "f2",
    type: "subscribe",
    title: "Footer mail",
    url: "https://forms.gle/f",
  },
  { id: "f3", type: "banner", text: "Footer banner", url: "https://a.vn/f3" },
  { id: "o1", type: "link", text: "Orphan", url: "https://a.vn/o1" },
];

const rich = (template: string, withShop: boolean) => ({
  schemaVersion: 1,
  template,
  profile: {
    title: "Son",
    subtitle: "Sub",
    avatar: "https://a.vn/avatar.png",
    socials: [
      { type: "instagram", url: "https://instagram.com/son" },
      { type: "zalo", url: "javascript:alert(1)" },
    ],
  },
  blocks,
  layout: {
    hero: { blocks: ["h1", "h2", "h3"] },
    main: {
      blocks: [
        "m1",
        "m2",
        "m3",
        ...(withShop ? ["m4"] : []),
        "m5",
        "m6",
        "m7",
        "m8",
        "m9",
      ],
    },
    footer: { blocks: ["f1", "f2", "f3"] },
  },
  catalog,
});

export const TEMPLATE_IDS = ["classic", "video-first", "shop-grid", "bento"];

/** Latest starter per template across all migrations (docs/template-authoring.md). */
export function starters(): Map<string, object> {
  const sql = readdirSync("supabase/migrations")
    .sort()
    .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))
    .join("\n");
  const out = new Map<string, object>();
  for (const [, json, key] of sql.matchAll(
    /'(\{.*?\})'::jsonb where key = '([\w-]+)'/g,
  ))
    out.set(key, JSON.parse(json.replaceAll("''", "'")));
  return out;
}

/** Name → v1 config: every starter, plus a rich page per template with and without a shop block. */
export function parityConfigs(): [string, object][] {
  return [
    ...[...starters()].map(([k, v]) => [`starter ${k}`, v] as [string, object]),
    ...TEMPLATE_IDS.flatMap((t) => [
      [`${t} rich`, rich(t, true)] as [string, object],
      [`${t} rich, category chips`, rich(t, false)] as [string, object],
    ]),
  ];
}

/** What a visitor can click, in document order: tracked block ids and link targets. */
export function clickables(html: string) {
  return {
    ids: [...html.matchAll(/data-block-id="([^"]*)"/g)].map(([, id]) => id),
    hrefs: [...html.matchAll(/href="([^"]*)"/g)].map(([, h]) => h),
  };
}
