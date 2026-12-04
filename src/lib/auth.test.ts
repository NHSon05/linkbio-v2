import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dashboardOrigin } from "./auth";

// Where Google sends users back after sign-in.
describe("dashboardOrigin", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses DASHBOARD_URL when set", () => {
    vi.stubEnv("DASHBOARD_URL", "https://staging.example.com/any/path");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(dashboardOrigin()).toBe("https://staging.example.com");
  });

  it("falls back to the live site only on a Production deploy", () => {
    vi.stubEnv("DASHBOARD_URL", "");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(dashboardOrigin()).toBe("https://eos-linktree.vercel.app");
  });

  it("stays on localhost elsewhere", () => {
    vi.stubEnv("DASHBOARD_URL", "");
    vi.stubEnv("PORT", "");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(dashboardOrigin()).toBe("http://localhost:3000");
    vi.stubEnv("VERCEL_ENV", "");
    expect(dashboardOrigin()).toBe("http://localhost:3000");
  });

  it("follows the dev server's port, so each worktree signs in on its own port", () => {
    vi.stubEnv("DASHBOARD_URL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("PORT", "3002");
    expect(dashboardOrigin()).toBe("http://localhost:3002");
  });
});
