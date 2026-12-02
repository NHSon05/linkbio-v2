#!/usr/bin/env node
// V2-50: seeds ONE published demo page (profile, banner, links, shop, 2-level catalog) on Staging or a local stack.
//
//   pnpm seed:demo [--dry-run]
//
// Env (from .env / .env.local): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
// SUPABASE_SECRET_KEY (or the older NEXT_SUPABASE_SECRET_KEY), DEMO_EMAIL, DEMO_PASSWORD.
// The secret key only creates the demo auth user. Every page write runs as that user through the dashboard's
// RPCs (create_page → save_draft → publish_page), so RLS, the 512 KB cap and the role checks apply.
// Rerunning updates the same page. Validation imports the app's own Zod schema (Node ≥ 23 strips TS types).
import { createClient } from "@supabase/supabase-js";
import { deflateSync, crc32 } from "node:zlib";
import { PageConfigSchema, SiteSchema } from "../src/lib/schemas/site.ts";
import { RESERVED_USERNAMES } from "../src/lib/schemas/username.ts";
import classic from "../src/templates/classic/template.json" with { type: "json" };

const SLUG = "shop-demo";
const TEMPLATE = "classic";
const STAGING_REF = "ufmapcififfzfmywivhm";
const dryRun = process.argv.includes("--dry-run");

const fail = (msg) => {
  console.error("seed-demo: " + msg);
  process.exit(1);
};

// ---------- Allowlist guard: local stack or the Staging project only ----------
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
let host = "";
try {
  host = new URL(url).hostname;
} catch {
  fail("NEXT_PUBLIC_SUPABASE_URL is missing or not a URL.");
}
if (!["localhost", "127.0.0.1", `${STAGING_REF}.supabase.co`].includes(host))
  fail(
    `refusing to run against ${host}: only localhost, 127.0.0.1 or Staging (${STAGING_REF}) are allowed.`,
  );

// ---------- Demo content ----------
// Placeholder product/affiliate URLs: real links are the owner's call.
const P = (id, title, price, color) => ({
  id,
  title,
  price,
  currency: "VND",
  url: `https://example.com/products/${id}`,
  color,
});
const PRODUCTS = [
  P("p-serum", "Serum Vitamin C 30ml", 289000, "f4b860"),
  P("p-toner", "Toner hoa hồng 150ml", 159000, "f2a7b8"),
  P("p-cream", "Kem dưỡng ẩm ban đêm", 345000, "c9b6e4"),
  P("p-sunscreen", "Kem chống nắng SPF50", 219000, "9fd3c7"),
  P("p-lipstick", "Son kem lì màu đỏ gạch", 179000, "d9534f"),
  P("p-cushion", "Phấn nước cushion", 399000, "e8c39e"),
  P("p-mascara", "Mascara chống trôi", 149000, "4a4a4a"),
];

function buildConfig(img) {
  return {
    schemaVersion: 1,
    template: TEMPLATE,
    theme: {},
    layout: {
      hero: { blocks: ["b-banner"] },
      main: {
        blocks: ["b-fb", "b-zalo", "b-card", "b-shop"],
      },
      footer: { blocks: ["b-foot"] },
    },
    profile: {
      avatar: img.avatar,
      title: "Demo Beauty Shop",
      subtitle: "Mỹ phẩm chính hãng · Link sản phẩm từ fanpage",
      socials: [
        { type: "facebook", url: "https://www.facebook.com/" },
        { type: "instagram", url: "https://www.instagram.com/" },
        { type: "tiktok", url: "https://www.tiktok.com/" },
      ],
    },
    blocks: [
      {
        id: "b-banner",
        type: "banner",
        text: "Sale cuối tháng: giảm đến 30%",
        subtext: "Chọn sản phẩm bên dưới, bấm để mua",
        thumbnail: img.banner,
        url: `/${SLUG}/skincare`,
      },
      {
        id: "b-fb",
        type: "link",
        text: "Fanpage Facebook",
        url: "https://www.facebook.com/",
      },
      {
        id: "b-zalo",
        type: "link",
        text: "Tư vấn qua Zalo",
        url: "https://example.com/zalo",
      },
      {
        id: "b-card",
        type: "card",
        text: "Cách chọn kem chống nắng",
        subtext: "Bài viết hướng dẫn cho da dầu và da khô",
        thumbnail: img["p-sunscreen"],
        url: "https://example.com/blog/chon-kem-chong-nang",
      },
      { id: "b-shop", type: "shop", title: "Sản phẩm nổi bật" },
      {
        id: "b-foot",
        type: "link",
        text: "Chính sách đổi trả",
        url: "https://example.com/doi-tra",
      },
    ],
    catalog: {
      products: PRODUCTS.map((p) => ({ ...p, image: img[p.id] })), // Zod strips color,
      collections: [],
      categories: [
        {
          id: "c-skincare",
          slug: "skincare",
          name: "Chăm sóc da",
          items: [],
          children: [
            {
              id: "c-skincare-serum",
              slug: "serum",
              name: "Serum & toner",
              items: ["p-serum", "p-toner"],
            },
            {
              id: "c-skincare-cream",
              slug: "kem-duong",
              name: "Kem dưỡng & chống nắng",
              items: ["p-cream", "p-sunscreen"],
            },
          ],
        },
        {
          id: "c-makeup",
          slug: "makeup",
          name: "Trang điểm",
          items: ["p-lipstick", "p-cushion", "p-mascara"],
          children: [],
        },
      ],
    },
  };
}

/** The app's checks: global slug rule, reserved names, Zod config, and every placed block allowed by its region. */
function validate(config) {
  if (RESERVED_USERNAMES.includes(SLUG)) fail(`slug ${SLUG} is reserved.`);
  SiteSchema.parse({ ...config, slug: SLUG }); // slug format + config
  const parsed = PageConfigSchema.parse(config);
  const types = new Map(parsed.blocks.map((b) => [b.id, b.type]));
  for (const [region, { blocks }] of Object.entries(parsed.layout)) {
    const allow = classic.regions[region].allow;
    for (const id of blocks)
      if (!allow.includes(types.get(id)))
        fail(`block ${id} (${types.get(id)}) is not allowed in ${region}.`);
  }
  const bytes = Buffer.byteLength(JSON.stringify(parsed));
  if (bytes > 524288) fail(`config is ${bytes} bytes, over the 512 KB cap.`);
  return { parsed, bytes };
}

/** Solid-colour RGB PNG (placeholder product photo) built with node:zlib only. */
function png(hex, w = 240, h = 240) {
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const row = Buffer.from([0, ...Array.from({ length: w }, () => rgb).flat()]);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const IMAGES = [
  ["avatar", "e6ca9a", 240, 240],
  ["banner", "cbd77e", 800, 400],
  ...PRODUCTS.map((p) => [p.id, p.color, 240, 240]),
];

// ---------- Dry run ----------
if (dryRun) {
  const fake = Object.fromEntries(
    IMAGES.map(([name]) => [
      name,
      `https://${host}/storage/v1/object/public/linktree-media/<company>/demo-${name}.png`,
    ]),
  );
  const { parsed, bytes } = validate(buildConfig(fake));
  // Same self-check as the upload path: the generated PNG must start with the PNG signature.
  if (png("ffffff", 2, 2).subarray(1, 4).toString() !== "PNG")
    fail("png encoder broken");
  const anon = createClient(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    {
      db: { schema: "linktree" },
      auth: { persistSession: false },
    },
  );
  const { data, error } = await anon
    .rpc("get_published_page", { p_path: "/" + SLUG })
    .maybeSingle();
  console.log(`dry run: target ${host}, slug /${SLUG}, template ${TEMPLATE}`);
  console.log(
    `config valid (PageConfigSchema): ${parsed.blocks.length} blocks, ${parsed.catalog.products.length} products, ` +
      `${parsed.catalog.categories.length} categories, ${bytes} bytes`,
  );
  console.log(
    `live page at /${SLUG}: ${error ? "lookup failed (" + error.message + ")" : data ? "exists (rerun would update it if the demo user owns it)" : "none"}`,
  );
  console.log(
    `would: create/find user DEMO_EMAIL (${process.env.DEMO_EMAIL ? "set" : "MISSING"}), sign in (DEMO_PASSWORD ${process.env.DEMO_PASSWORD ? "set" : "MISSING"}), ` +
      `upload ${IMAGES.length} PNGs to linktree-media, create_page if missing, save_draft, publish_page.`,
  );
  process.exit(0);
}

// ---------- Real run ----------
const env = {
  publishable: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  secret:
    process.env.SUPABASE_SECRET_KEY || process.env.NEXT_SUPABASE_SECRET_KEY,
  email: process.env.DEMO_EMAIL,
  password: process.env.DEMO_PASSWORD,
};
const missing = Object.entries({
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.publishable,
  SUPABASE_SECRET_KEY: env.secret,
  DEMO_EMAIL: env.email,
  DEMO_PASSWORD: env.password,
}).flatMap(([k, v]) => (v ? [] : [k]));
if (missing.length) fail("missing env: " + missing.join(", "));

const opts = {
  db: { schema: "linktree" },
  auth: { persistSession: false, autoRefreshToken: false },
};
const admin = createClient(url, env.secret, opts);
const created = await admin.auth.admin.createUser({
  email: env.email,
  password: env.password,
  email_confirm: true,
  user_metadata: { full_name: "Demo Beauty Shop" },
});
if (created.error && created.error.code !== "email_exists")
  fail("could not create demo user: " + created.error.message);
console.log(created.error ? "demo user exists" : "demo user created");

const db = createClient(url, env.publishable, opts);
const { data: auth, error: signInError } = await db.auth.signInWithPassword({
  email: env.email,
  password: env.password,
});
if (signInError) fail("sign-in as demo user failed: " + signInError.message);

const { data: member, error: memberError } = await db
  .from("company_members")
  .select("company_id, role")
  .eq("user_id", auth.user.id)
  .maybeSingle();
if (memberError || !member)
  fail("demo user has no company: " + (memberError?.message ?? "no row"));

// Images: fixed names per company, so reruns reuse them (the bucket has no update policy, so no overwrite).
const media = db.storage.from("linktree-media");
const img = {};
for (const [name, color, w, h] of IMAGES) {
  const path = `${member.company_id}/demo-${name}.png`;
  const bytes = png(color, w, h);
  const { error } = await media.upload(path, bytes, {
    contentType: "image/png",
    upsert: false,
  });
  if (error && error.statusCode !== "409" && !/exists/i.test(error.message))
    fail(`upload ${name} failed: ${error.message}`);
  if (!error) {
    const { error: rowError } = await db.from("media_assets").insert({
      owner_id: auth.user.id,
      company_id: member.company_id,
      storage_path: path,
      mime_type: "image/png",
      bytes: bytes.length,
    });
    if (rowError) {
      await media.remove([path]);
      fail(`media record ${name} failed: ${rowError.message}`);
    }
  }
  img[name] = media.getPublicUrl(path).data.publicUrl;
}
console.log(`images ready: ${IMAGES.length}`);

const { parsed } = validate(buildConfig(img));

// Find the page in the demo user's company (RLS), or create it. 409 = the slug belongs to someone else.
let { data: page, error: pageError } = await db
  .from("pages")
  .select("id, draft_version_id")
  .eq("slug", SLUG)
  .maybeSingle();
if (pageError) fail("page lookup failed: " + pageError.message);
if (!page) {
  const res = await db
    .rpc("create_page", { p_template_key: TEMPLATE, p_slug: SLUG })
    .single();
  if (res.status === 409)
    fail(`slug ${SLUG} is owned by another account; not touching it.`);
  if (res.error)
    fail(`create_page failed (${res.status}): ${res.error.message}`);
  page = res.data;
  console.log(`page created: ${page.id}`);
} else console.log(`page found: ${page.id}`);

const { data: draft, error: draftError } = await db
  .from("page_versions")
  .select("revision")
  .eq("id", page.draft_version_id)
  .single();
if (draftError) fail("draft lookup failed: " + draftError.message);

const saved = await db.rpc("save_draft", {
  p_page_id: page.id,
  p_expected_revision: draft.revision,
  p_config: parsed,
});
if (saved.error)
  fail(`save_draft failed (${saved.status}): ${saved.error.message}`);
const revision = Number(saved.data[0].revision);

const published = await db
  .rpc("publish_page", { p_page_id: page.id, p_expected_revision: revision })
  .single();
if (published.error)
  fail(`publish_page failed (${published.status}): ${published.error.message}`);
console.log(
  `published /${published.data.slug} revision ${published.data.revision}`,
);
// The dashboard's publish also refreshes the public cache (updateTag); this script cannot. A first publish shows
// at once; later content changes need one "Xuất bản" click in the dashboard to reach the cached public page.
await db.auth.signOut();
