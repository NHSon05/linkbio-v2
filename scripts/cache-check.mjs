#!/usr/bin/env node
// V2-04: measures public-page caching on a running deployment. Read-only: GET requests only.
//
//   node scripts/cache-check.mjs <baseUrl> <pagePath> [--steps publish,rename,redeploy] [--new-path /x/y] [--out file.json] [--browser]
//
// Always: unknown path → 404, then cold and warm requests to <pagePath>.
// `built` = Date − Age: when the served HTML (and the page data in it) was rendered.
// --browser: also loads the page in headless Chromium (fresh profile, no browser cache) and lists every
// response with where it came from: Vercel CDN cache, Supabase/Cloudflare CDN cache, or the server.
// Optional steps pause and ask you to act in the dashboard (publish a change, rename the slug, redeploy),
// then measure how long until the public page reflects it.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args.splice(i, 2)[1];
};
const steps = (flag("steps") ?? "").split(",").filter(Boolean);
const newPath = flag("new-path");
const out = flag("out");
const browserIndex = args.indexOf("--browser");
const useBrowser = browserIndex !== -1 && !!args.splice(browserIndex, 1);
const [baseUrl, pagePath] = args;
if (!baseUrl || !pagePath?.startsWith("/")) {
  console.error(
    "usage: node scripts/cache-check.mjs <baseUrl> <pagePath> [--steps publish,rename,redeploy] [--new-path /x/y] [--out file.json] [--browser]",
  );
  process.exit(2);
}
if (steps.includes("rename") && !newPath) {
  console.error("--steps rename needs --new-path (the path after renaming)");
  process.exit(2);
}

const results = [];
let failures = 0;

/** Visible text only, so the hash changes with page content but not with per-request script ids. */
function contentHash(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

async function probe(label, path, expect) {
  const started = performance.now();
  const res = await fetch(new URL(path, baseUrl), {
    redirect: "manual",
    headers: { "cache-control": "no-cache" },
  });
  const body = await res.text();
  const row = {
    label,
    path,
    status: res.status,
    ms: Math.round(performance.now() - started),
    cache: res.headers.get("x-vercel-cache") ?? "-",
    age: res.headers.get("age") ?? "-",
    region: (res.headers.get("x-vercel-id") ?? "-").split("::")[0],
    location: res.headers.get("location") ?? undefined,
    hash: res.status === 200 ? contentHash(body) : "-",
    built: builtAt(res.headers.get("date"), res.headers.get("age")),
  };
  row.ok = expect ? expect(row) : true;
  if (!row.ok) failures++;
  results.push(row);
  console.log(
    `${row.ok ? "ok  " : "FAIL"} ${label.padEnd(22)} ${String(row.status).padEnd(4)} ${String(row.ms).padStart(5)}ms cache=${row.cache.padEnd(9)} age=${row.age.padEnd(5)} built=${row.built} region=${row.region} hash=${row.hash}${row.location ? ` → ${row.location}` : ""}`,
  );
  return row;
}

/** When the response was rendered: Date − Age (UTC time), or Date itself when nothing cached it. */
function builtAt(date, age) {
  const at = Date.parse(date ?? "");
  if (Number.isNaN(at)) return "-";
  return (
    new Date(at - (Number(age) || 0) * 1000).toISOString().slice(11, 19) + "Z"
  );
}

const CDN_HITS = new Set(["HIT", "STALE", "PRERENDER", "REVALIDATED"]);
/** Which network answered a response, from its headers (keys are lowercase in Playwright). */
function servedBy(h) {
  const [via, cache, pop] = h["x-vercel-cache"]
    ? ["vercel", h["x-vercel-cache"], h["x-vercel-id"]?.split("::")[0]]
    : h["cf-cache-status"]
      ? ["cloudflare", h["cf-cache-status"], h["cf-ray"]?.split("-").pop()]
      : h["x-cache"]
        ? ["cdn", h["x-cache"].split(" ")[0], h["x-amz-cf-pop"]]
        : ["unknown", "-", "-"];
  const from = CDN_HITS.has(cache.toUpperCase())
    ? "CDN cache"
    : via === "unknown"
      ? "?"
      : "server";
  return { via, cache, pop: pop ?? "-", from };
}

/** Loads the page like a visitor and reports where each response came from. */
async function browserLoad(path) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const rows = [];
  page.on("response", (r) => {
    if (!r.url().startsWith("http")) return;
    const h = r.headers();
    const u = new URL(r.url());
    rows.push({
      url: u.host + u.pathname,
      status: r.status(),
      type: r.request().resourceType(),
      age: h.age ?? "-",
      built: builtAt(h.date, h.age),
      ...servedBy(h),
    });
  });
  const started = performance.now();
  await page.goto(new URL(path, baseUrl).href, { waitUntil: "networkidle" });
  const ms = Math.round(performance.now() - started);
  await browser.close();

  console.log(`\nheadless load of ${path}: ${rows.length} responses, ${ms}ms`);
  for (const r of rows)
    console.log(
      `  ${r.from.padEnd(9)} ${r.via.padEnd(10)} ${r.cache.padEnd(9)} pop=${r.pop.padEnd(5)} age=${r.age.padEnd(6)} built=${r.built} ${String(r.status).padEnd(4)} ${r.type.padEnd(10)} ${r.url.slice(0, 90)}`,
    );
  const count = (from) => rows.filter((r) => r.from === from).length;
  console.log(
    `  total: CDN cache ${count("CDN cache")}, server ${count("server")}, unknown ${count("?")}`,
  );
  results.push({ label: "headless load", path, ms, responses: rows });
}

/** Polls until check(row) is true or the timeout passes; records the seconds it took. */
async function waitFor(label, path, check, timeoutS = 60) {
  const started = Date.now();
  for (;;) {
    const row = await probe(label, path);
    if (check(row)) {
      row.seconds = Math.round((Date.now() - started) / 100) / 10;
      console.log(`     ${label}: reflected after ${row.seconds}s`);
      return row;
    }
    if (Date.now() - started > timeoutS * 1000) {
      row.ok = false;
      failures++;
      console.log(`FAIL ${label}: not reflected within ${timeoutS}s`);
      return row;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const rl = steps.length
  ? createInterface({ input: process.stdin, output: process.stdout })
  : null;
const pause = (msg) => rl.question(`\n>>> ${msg} Press Enter when done. `);

await probe(
  "unknown path → 404",
  `/zz-cache-check-${Date.now()}/missing`,
  (r) => r.status === 404,
);
const cold = await probe("page (first)", pagePath, (r) => r.status === 200);
await probe(
  "page (warm)",
  pagePath,
  (r) => r.status === 200 && r.hash === cold.hash,
);

if (useBrowser) await browserLoad(pagePath);

let current = cold.hash;
if (steps.includes("publish")) {
  await pause(`Change something visible on ${pagePath} and click "Xuất bản".`);
  const fresh = await waitFor(
    "after publish",
    pagePath,
    (r) => r.status === 200 && r.hash !== current,
  );
  current = fresh.hash;
  await probe(
    "after publish (warm)",
    pagePath,
    (r) => r.status === 200 && r.hash === current,
  );
}
if (steps.includes("rename")) {
  await pause(`Rename the page so its address becomes ${newPath}.`);
  await waitFor(
    "old path redirects",
    pagePath,
    (r) => r.status >= 300 && r.status < 400 && r.location?.endsWith(newPath),
  );
  await probe("new path", newPath, (r) => r.status === 200);
}
if (steps.includes("redeploy")) {
  const path = steps.includes("rename") ? newPath : pagePath;
  await pause(
    "Redeploy the app (same code) and wait until the deployment is ready.",
  );
  await probe(
    "after redeploy (first)",
    path,
    (r) => r.status === 200 && r.hash === current,
  );
  await probe(
    "after redeploy (warm)",
    path,
    (r) => r.status === 200 && r.hash === current,
  );
}
rl?.close();

if (out)
  writeFileSync(
    out,
    JSON.stringify({ baseUrl, at: new Date().toISOString(), results }, null, 2),
  );
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
