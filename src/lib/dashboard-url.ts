import { addTransitionType, startTransition } from "react";
import { isValidGlobalSlug } from "./slug";

export const WORKSPACE_NAVIGATION = "workspace-navigation";

const viewPaths = {
  home: undefined,
  bio: "content",
  products: "shop",
  slug: "design",
  website: "website",
} as const;

export type Section = keyof typeof viewPaths;

export function isDashboardPath(pathname: string) {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

export function editorSection(tab: string): Section {
  return Object.hasOwn(viewPaths, tab) ? (tab as Section) : "home";
}

/** The public address remains /{slug}, with all editor sections under /dashboard. */
export function workspaceUrl(view: Section, slug?: string) {
  if (!slug) return "/";
  const subpath = viewPaths[view];
  return (
    "/dashboard/" + encodeURIComponent(slug) + (subpath ? "/" + subpath : "")
  );
}

/** A view change keeps the current editor mounted, including its unsaved draft. */
export function navigateWorkspace(view: Section, slug?: string) {
  const path = workspaceUrl(view, slug);
  if (window.location.pathname === path) return;
  startTransition(() => {
    addTransitionType(WORKSPACE_NAVIGATION);
    window.history.pushState(null, "", path);
  });
}

export function parseWorkspacePath(
  pathname: string,
): { slug: string; view: Section } | null {
  const [root, dashboard, slug, part, ...rest] = pathname.split("/");
  if (
    root !== "" ||
    dashboard !== "dashboard" ||
    !slug ||
    !isValidGlobalSlug(slug) ||
    part === "" ||
    rest.length
  )
    return null;
  const view = (Object.keys(viewPaths) as Section[]).find(
    (section) => viewPaths[section] === part,
  );
  return view ? { slug, view } : null;
}
