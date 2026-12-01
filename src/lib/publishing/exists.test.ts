import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
const createAdminClient = vi.fn(() => ({ rpc }) as unknown);
// V2-24d: the lookup uses the server-only secret-key client (linktree_get_published_page is service_role only).
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: () => createAdminClient(),
}));

import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  APP_PATHS,
  APP_ROOTS,
  isStrayPublicPath,
  lookupPublicPage,
  publicPagePath,
} from "./exists";

/**
 * Every page or route handler URL in src/app, route groups removed. Dynamic segments are kept (e.g.
 * /api/[id]) so a new dynamic app route fails the APP_PATHS test; only (public) owns dynamic routes.
 */
function staticAppPaths(
  dir = join(process.cwd(), "src/app"),
  url = "",
): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory())
      return /^(page|route)\.tsx?$/.test(entry.name) ? [url || "/"] : [];
    if (entry.name === "(public)") return [];
    const next = entry.name.startsWith("(") ? url : `${url}/${entry.name}`;
    return staticAppPaths(join(dir, entry.name), next);
  });
}

type Result = { data: unknown; error: unknown };
const none: Result = { data: null, error: null };
/** Configures what linktree_get_published_page answers per path; unknown paths answer no row. */
const answers = (byPath: Record<string, Result>) =>
  rpc.mockImplementation((_: string, { p_path }: { p_path: string }) => ({
    select: () => ({
      maybeSingle: () => Promise.resolve(byPath[p_path] ?? none),
    }),
  }));
const answer = (result: Result) =>
  rpc.mockReturnValue({
    select: () => ({ maybeSingle: () => Promise.resolve(result) }),
  });
const live = (categories: unknown = []): Result => ({
  data: { redirect_to: null, categories },
  error: null,
});
const moved = (to: string): Result => ({
  data: { redirect_to: to },
  error: null,
});
const catalog = [
  { slug: "laptops", children: [{ slug: "macbook" }] },
  { slug: "phones", children: [] },
];

describe("publicPagePath", () => {
  it.each([
    "/tech-review",
    "/son/tech-review",
    "/son/a",
    "/tech-review/laptops/macbook",
    // Not app routes any more: reserved names are checked by the database alone (V2-24b).
    "/register",
    // No API routes since the events endpoint went away (GA4 later, V2-25d): the database reserves "api".
    "/api",
    "/api/v1",
  ])("reads %j", (path) => {
    expect(publicPagePath(path)).toBe(path);
  });

  it.each([
    "/",
    "/ab",
    "/login",
    "/dashboard",
    "/dashboard/shop-demo",
    "/dashboard/shop-demo/content",
    "/auth/callback",
    "/auth/confirm",
    "/auth/inactive",
    "/son/a/b/c",
    "/son/Laptops/x",
    "/son/a/" + "x".repeat(41),
    "/son/" + "x".repeat(41),
    "/login/laptops",
    "/son/",
    "/son/-x",
    "/Tech-Review",
    "/favicon.ico",
    "/_next/static",
  ])("ignores %j", (path) => {
    expect(publicPagePath(path)).toBeNull();
  });
});

describe("isStrayPublicPath (V2-31b)", () => {
  it("lists the first segment of every app route", () => {
    const roots = new Set(
      staticAppPaths()
        .filter((p) => p !== "/")
        .map((p) => p.split("/")[1]),
    );
    expect([...roots].sort()).toEqual([...APP_ROOTS].sort());
  });

  it("lists every static 2–3 segment app route", () => {
    const deep = staticAppPaths().filter((p) =>
      [3, 4].includes(p.split("/").length) && !p.includes("["),
    );
    expect(deep.sort()).toEqual([...APP_PATHS].sort());
  });

  it("routes dashboard editor paths without a public lookup", () => {
    expect(isStrayPublicPath("/dashboard/shop-demo/content")).toBe(false);
    expect(isStrayPublicPath("/dashboard/shop-demo/unknown")).toBe(true);
    expect(isStrayPublicPath("/dashboard/shop-demo/content/extra")).toBe(true);
  });

  it.each([
    "/login/x",
    "/auth/x",
    "/auth/confirm",
    "/auth/confirm/verify",
    "/login/x/y",
    "/ab/laptop",
    "/son-hong/-x",
    "/son-hong/Laptop",
    "/son-hong/laptop/Mac",
    "/son-hong//x",
  ])("answers 404 for %j", (path) => {
    expect(isStrayPublicPath(path)).toBe(true);
  });

  it.each([
    ...APP_PATHS,
    "/son-hong",
    "/Son-Hong",
    "/son-hong/laptop",
    "/son-hong/laptop/macbook",
    "/img/mug.svg",
    "/.well-known/security.txt",
    "/_next/x",
    "/a/b/c/d",
  ])("leaves %j to the lookup or to Next", (path) => {
    expect(isStrayPublicPath(path)).toBe(false);
  });
});

describe("lookupPublicPage", () => {
  // Block body: a function returned from beforeEach would run as a cleanup hook.
  beforeEach(() => {
    rpc.mockReset();
  });

  it("finds a live page and asks again next time (a rename must show at once)", async () => {
    answer({ data: { redirect_to: null }, error: null });
    expect(await lookupPublicPage("/live-page")).toBe("page");
    answer({ data: { redirect_to: "/renamed" }, error: null });
    expect(await lookupPublicPage("/live-page")).toEqual({
      redirectTo: "/renamed",
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("linktree_get_published_page", {
      p_path: "/live-page",
    });
  });

  it("answers null for a missing or hidden page (the RPC returns no row for either)", async () => {
    answer({ data: null, error: null });
    expect(await lookupPublicPage("/missing")).toBeNull();
  });

  it.each(["https://evil.example", "//evil.example", "/a/b", "/loop-page"])(
    "rejects redirect target %j",
    async (target) => {
      answer({ data: { redirect_to: target }, error: null });
      expect(await lookupPublicPage("/loop-page")).toBeNull();
    },
  );

  it("treats a Supabase error as a page", async () => {
    answer({ data: null, error: { message: "down" } });
    expect(await lookupPublicPage("/outage")).toBe("page");
  });
  it("finds categories and subcategories of a live page (V2-31b)", async () => {
    answers({ "/shop": live(catalog) });
    expect(await lookupPublicPage("/shop/laptops")).toBe("page");
    expect(await lookupPublicPage("/shop/laptops/macbook")).toBe("page");
    expect(await lookupPublicPage("/shop/phones")).toBe("page");
  });

  it("answers 404 for unknown categories and subcategories", async () => {
    answers({ "/shop": live(catalog) });
    expect(await lookupPublicPage("/shop/tablets")).toBeNull();
    expect(await lookupPublicPage("/shop/laptops/gaming")).toBeNull();
    expect(await lookupPublicPage("/shop/macbook")).toBeNull();
    expect(await lookupPublicPage("/shop/phones/macbook")).toBeNull();
    answers({ "/plain": live(null) });
    expect(await lookupPublicPage("/plain/laptops")).toBeNull();
  });

  it("reads the category tree only for category paths", async () => {
    const calls: [string, string][] = [];
    rpc.mockImplementation((_: string, { p_path }: { p_path: string }) => ({
      select: (columns: string) => {
        calls.push([p_path, columns]);
        return { maybeSingle: () => Promise.resolve(live(catalog)) };
      },
    }));
    await lookupPublicPage("/shop");
    await lookupPublicPage("/shop/laptops/macbook");
    await lookupPublicPage("/shop/laptops");
    expect(calls).toEqual([
      ["/shop", "redirect_to"],
      ["/shop", "redirect_to, categories:config->catalog->categories"],
      ["/shop", "redirect_to, categories:config->catalog->categories"],
    ]);
  });

  it("keeps the category part when the page was renamed", async () => {
    answers({ "/old-shop": moved("/shop") });
    expect(await lookupPublicPage("/old-shop/laptops")).toEqual({
      redirectTo: "/shop/laptops",
    });
    expect(await lookupPublicPage("/old-shop/laptops/macbook")).toEqual({
      redirectTo: "/shop/laptops/macbook",
    });
  });

  it("rejects unsafe or looping targets for category paths too", async () => {
    answers({ "/old-shop": moved("https://evil.example") });
    expect(await lookupPublicPage("/old-shop/laptops")).toBeNull();
    answers({ "/old-shop": moved("/old-shop") });
    expect(await lookupPublicPage("/old-shop/laptops")).toBeNull();
  });

  it("treats a page as live when the secret key is not configured", async () => {
    createAdminClient.mockReturnValueOnce(null);
    expect(await lookupPublicPage("/no-secret")).toBe("page");
    expect(rpc).not.toHaveBeenCalled();
  });
});
