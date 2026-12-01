import { describe, expect, it } from "vitest";
import {
  editorSection,
  isDashboardPath,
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

  it("uses the picker for links without a slug and reserves /dashboard", () => {
    expect(workspaceUrl("bio")).toBe("/");
    expect(isDashboardPath("/dashboard")).toBe(true);
    expect(isDashboardPath("/dashboard/shop-demo")).toBe(true);
    expect(isDashboardPath("/dashboards")).toBe(false);
  });

  it.each([
    "/",
    "/shop-demo",
    "/dashboardx/a",
    "/dashboard/UPPER/content",
    "/dashboard/%2e%2e/shop",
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

  it("maps supported ID-link tabs and uses the overview for unknown values", () => {
    expect(editorSection("products")).toBe("products");
    expect(editorSection("constructor")).toBe("home");
    expect(editorSection("")).toBe("home");
  });
});
