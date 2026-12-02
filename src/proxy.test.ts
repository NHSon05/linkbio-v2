import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: null }) },
  }),
}));

vi.mock("@/lib/auth", () => ({
  GOOGLE_CALLBACK_PATH: "/auth/callback",
  getSupabaseEnv: () => ({
    url: "http://127.0.0.1:54321",
    key: "test-publishable-key",
  }),
}));

vi.mock("@/lib/publishing/exists", () => ({
  isStrayPublicPath: () => false,
  publicPagePath: () => null,
  lookupPublicPage: vi.fn(),
}));

describe("dashboard sign-in redirects", () => {
  it.each([
    "/?page=26b6c63d-519c-44d9-8f98-2a1bd7b4b229&tab=bio",
    "/?social=fc9f067f-7be6-43bf-b7a0-8aff5937e6bd",
    "/dashboard/demo-shop/content?from=eos",
  ])("preserves %s as the post-login destination", async (path) => {
    const response = await proxy(
      new NextRequest("https://linkbio.example" + path),
    );
    const redirect = new URL(response.headers.get("location")!);

    expect(response.status).toBe(307);
    expect(redirect.pathname).toBe("/login");
    expect(redirect.searchParams.get("next")).toBe(path);
  });

  it("sends the picker to the default login destination", async () => {
    const response = await proxy(new NextRequest("https://linkbio.example/"));

    expect(response.headers.get("location")).toBe(
      "https://linkbio.example/login",
    );
  });
});
