/**
 * Dashboard addresses: /dashboard, /dashboard/{slug}[/{view}]. Shared by the editor (client), the server
 * page, server actions and the proxy, so it must stay free of server-only and client-only imports.
 */
const views = {
  home: undefined,
  /** Nội dung, Links tab. */
  bio: "content",
  /** Nội dung, Shop tab ("Cửa hàng"). */
  products: "shop",
  /** Design / template ("Slug" in the sidebar). */
  slug: "design",
  website: "website",
} as const;

export type Section = keyof typeof views;

/** The path of a dashboard section; without a slug, /dashboard (which opens the first page). */
export function workspaceUrl(view: Section, slug?: string) {
  if (!slug) return "/dashboard";
  const part = views[view];
  return "/dashboard/" + encodeURIComponent(slug) + (part ? "/" + part : "");
}

/** Inverse of workspaceUrl(); null for a path it never builds (unknown view, extra segments). */
export function parseWorkspacePath(
  pathname: string,
): { slug?: string; view: Section } | null {
  const [root, dashboard, slug, part, ...rest] = pathname.split("/");
  if (root !== "" || dashboard !== "dashboard" || rest.length) return null;
  if (!slug) return part === undefined ? { view: "home" } : null;
  const view = (Object.keys(views) as Section[]).find(
    (id) => views[id] === (part || undefined),
  );
  return view && part !== "" ? { slug, view } : null;
}

/** Old dashboard links (/?tab=…&slug=…) → their path; unknown tabs open the page's home. */
export function legacyDashboardUrl(params: URLSearchParams) {
  const tab = params.get("tab") ?? "";
  const view = Object.hasOwn(views, tab) ? (tab as Section) : "home";
  return workspaceUrl(view, params.get("slug") ?? undefined);
}
