import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { getUser, isActiveAppUser, lookupProductMetadata } = vi.hoisted(() => ({
  getUser: vi.fn(),
  isActiveAppUser: vi.fn(),
  lookupProductMetadata: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  createSessionClient: () => ({ auth: { getUser } }),
  isActiveAppUser,
}));
vi.mock("@/lib/product-metadata", () => ({ lookupProductMetadata }));

import { POST } from "./route";

function request(url: string) {
  return new Request("https://linkbio.example/api/v1/products/metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

describe("product metadata endpoint", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "user" } } });
    isActiveAppUser.mockResolvedValue(true);
  });

  it("requires an active app user before contacting the storefront", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    isActiveAppUser.mockResolvedValueOnce(false);
    const url = "https://store.example/products/hat";
    expect((await POST(request(url))).status).toBe(401);
    expect((await POST(request(url))).status).toBe(403);
    expect(lookupProductMetadata).not.toHaveBeenCalled();
  });

  it("rejects local destinations before starting lookup", async () => {
    expect((await POST(request("http://localhost"))).status).toBe(400);
    expect(lookupProductMetadata).not.toHaveBeenCalled();
  });

  it("returns partial metadata without caching it", async () => {
    lookupProductMetadata.mockResolvedValue({ title: "Hat" });
    const url = "https://store.example/products/hat?ref=affiliate";
    const response = await POST(request(url));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual({ data: { title: "Hat" } });
    expect(lookupProductMetadata).toHaveBeenCalledWith(
      new URL(url),
      expect.any(AbortSignal),
    );
  });
});
