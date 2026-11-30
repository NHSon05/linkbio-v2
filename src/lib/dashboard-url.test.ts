import { describe, expect, it } from "vitest";
import {
  legacyDashboardUrl,
  parseWorkspacePath,
  workspaceUrl,
  type Section,
} from "./dashboard-url";

const paths: [Section, string][] = [
  ["home", "/dashboard/shop-demo"],
  ["bio", "/dashboard/shop-demo/content"],
  ["products", "/dashboard/shop-demo/shop"],
  ["slug", "/dashboard/shop-demo/design"],
  ["website", "/dashboard/shop-demo/website"],
];

describe("dashboard URLs", () => {
  it.each(paths)("%s ↔ %s", (view, path) => {
    expect(workspaceUrl(view, "shop-demo")).toBe(path);
    expect(parseWorkspacePath(path)).toEqual({ slug: "shop-demo", view });
  });

  it("without a slug, every section is /dashboard", () => {
    expect(workspaceUrl("bio")).toBe("/dashboard");
    expect(parseWorkspacePath("/dashboard")).toEqual({ view: "home" });
  });

  it.each([
    "/",
    "/shop-demo",
    "/dashboardx/a",
    "/dashboard//content",
    "/dashboard/shop-demo/",
    "/dashboard/shop-demo/bio",
    "/dashboard/shop-demo/products",
    "/dashboard/shop-demo/home",
    "/dashboard/shop-demo/constructor",
    "/dashboard/shop-demo/content/x",
  ])("rejects %j", (path) => {
    expect(parseWorkspacePath(path)).toBeNull();
  });

  it.each([
    ["tab=bio&slug=x", "/dashboard/x/content"],
    ["tab=products&slug=x", "/dashboard/x/shop"],
    ["tab=slug&slug=x", "/dashboard/x/design"],
    ["tab=website&slug=x", "/dashboard/x/website"],
    ["tab=home&slug=x", "/dashboard/x"],
    ["slug=x", "/dashboard/x"],
    ["tab=toString&slug=x", "/dashboard/x"],
    ["tab=bio", "/dashboard"],
    ["", "/dashboard"],
    // Untrusted query: never another path or host.
    ["slug=../../evil", "/dashboard/..%2F..%2Fevil"],
    ["slug=//evil.example", "/dashboard/%2F%2Fevil.example"],
  ])("old /?%s → %s", (query, path) => {
    expect(legacyDashboardUrl(new URLSearchParams(query))).toBe(path);
  });
});
