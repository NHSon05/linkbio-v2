import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./public-page", async (original) => ({
  ...(await original<typeof import("./public-page")>()),
  readPublicPage: vi.fn(),
}));

import { lookupProductMetadata } from ".";
import { isPublicAddress, publicHttpUrl, readPublicPage } from "./public-page";

const readPage = vi.mocked(readPublicPage);
const signal = new AbortController().signal;

afterEach(() => {
  readPage.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("product metadata", () => {
  it("reads the Amazon product title and primary image without Open Graph", async () => {
    const pasted = new URL(
      "https://www.amazon.com/Electric-Picks-Parker-Hoops/dp/B0ABC12XYZ?tag=test-20&ref_=pd_hp",
    );
    const canonical = new URL("https://www.amazon.com/dp/B0ABC12XYZ");
    readPage.mockResolvedValueOnce({
      urls: [canonical],
      url: canonical,
      body: `<span id="productTitle">Electric Picks <strong>Parker Hoops</strong> &amp; accessories</span>
        <img id="landingImage" src="/small.jpg" data-old-hires="https://m.media-amazon.com/images/I/large.jpg">`,
    });

    await expect(lookupProductMetadata(pasted, signal)).resolves.toEqual({
      title: "Electric Picks Parker Hoops & accessories",
      image: "https://m.media-amazon.com/images/I/large.jpg",
    });
    expect(readPage).toHaveBeenCalledExactlyOnceWith(
      canonical,
      "text/html",
      expect.any(AbortSignal),
    );
    expect(pasted.search).toBe("?tag=test-20&ref_=pd_hp");
  });

  it("resolves an Amazon short link and retries the regional ASIN URL for product data", async () => {
    const short = new URL("https://amzn.to/example");
    const resolved = new URL(
      "https://www.amazon.co.uk/gp/product/B09B2SBHQK?tag=test-21",
    );
    const canonical = new URL("https://www.amazon.co.uk/dp/B09B2SBHQK");
    readPage
      .mockResolvedValueOnce({ urls: [short, resolved], url: resolved })
      .mockResolvedValueOnce({
        urls: [canonical],
        url: canonical,
        body: `<span id="productTitle">Smart display</span>
          <img id="landingImage" src="/thumbnail.jpg" data-a-dynamic-image='{"https://m.media-amazon.com/small.jpg":[315,300],"https://m.media-amazon.com/large.jpg":[1200,1000],"http://localhost/private.png":[3000,2300]}'>`,
      });

    await expect(lookupProductMetadata(short, signal)).resolves.toEqual({
      title: "Smart display",
      image: "https://m.media-amazon.com/large.jpg",
    });
    expect(readPage).toHaveBeenNthCalledWith(
      2,
      canonical,
      "text/html",
      expect.any(AbortSignal),
    );
  });

  it("leaves Amazon's verification image out and falls back to a readable product slug", async () => {
    const pasted = new URL(
      "https://www.amazon.com/Gold-Hoop-Earrings/dp/B0ABC12XYZ",
    );
    const canonical = new URL("https://www.amazon.com/dp/B0ABC12XYZ");
    const challenge = new URL("https://www.amazon.com/errors/validateCaptcha");
    readPage.mockResolvedValueOnce({
      urls: [canonical, challenge],
      url: challenge,
      body: '<meta property="og:title" content="Amazon"><meta property="og:image" content="/logo.jpg">',
    });

    await expect(lookupProductMetadata(pasted, signal)).resolves.toEqual({
      title: "Gold Hoop Earrings",
    });
    expect(readPage).toHaveBeenCalledTimes(1);
  });

  it("does not treat a lookalike domain as an Amazon marketplace", async () => {
    const url = new URL("https://amazon.com.example.net/Hat/dp/B0ABC12XYZ");
    readPage.mockResolvedValueOnce({ urls: [url], url });

    await expect(lookupProductMetadata(url, signal)).resolves.toEqual({});
    expect(readPage).toHaveBeenCalledExactlyOnceWith(
      url,
      "text/html",
      expect.any(AbortSignal),
    );
  });

  it("reads Open Graph from the resolved storefront and expands the image URL", async () => {
    const start = new URL("https://short.example/abc");
    const url = new URL("https://store.example/products/hat");
    readPage.mockResolvedValueOnce({
      urls: [start, url],
      url,
      body: `<script>const text = '<meta property="og:title" content="Incorrect">'</script>
        <META content='Hat &amp; Scarf' PROPERTY='og:title'>
        <meta property="og:image" content="/media/hat.jpg">`,
    });
    await expect(lookupProductMetadata(start, signal)).resolves.toEqual({
      title: "Hat & Scarf",
      image: "https://store.example/media/hat.jpg",
    });
    expect(readPage).toHaveBeenCalledTimes(1);
  });

  it("uses Shopify's locale-aware product JSON when HTML has no image", async () => {
    const url = new URL(
      "https://store.example/fr/collections/winter/products/hat?ref=original",
    );
    const ajax = new URL("https://store.example/fr/products/hat.js");
    readPage
      .mockResolvedValueOnce({
        urls: [url],
        url,
        body: '<meta property="og:title" content="Store">',
      })
      .mockResolvedValueOnce({
        urls: [ajax],
        url: ajax,
        body: JSON.stringify({
          title: "Hat",
          featured_image: "//cdn.shopify.com/hat.jpg",
        }),
      });
    await expect(lookupProductMetadata(url, signal)).resolves.toEqual({
      title: "Hat",
      image: "https://cdn.shopify.com/hat.jpg",
    });
    expect(readPage).toHaveBeenNthCalledWith(
      2,
      ajax,
      "application/json",
      expect.any(AbortSignal),
    );
    expect(url.search).toBe("?ref=original");
  });

  it("uses the official Shopee API for the product found before a verification redirect", async () => {
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_APP_ID", "test-app");
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_SECRET", "test-secret");
    const start = new URL("https://s.shopee.vn/example");
    const product = new URL(
      "https://shopee.vn/hat-i.123.456?image_ids=cn-11134207-820l4-mmbfzer4voxvfc",
    );
    const url = new URL("https://shopee.vn/verify");
    readPage.mockResolvedValueOnce({ urls: [start, product, url], url });
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        data: {
          productOfferV2: {
            nodes: [
              {
                productName: "Hat",
                imageUrl: "https://down-vn.img.susercontent.com/hat",
              },
            ],
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetch);

    await expect(lookupProductMetadata(start, signal)).resolves.toEqual({
      title: "Hat",
      image: "https://down-vn.img.susercontent.com/hat",
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://open-api.affiliate.shopee.vn/graphql",
      expect.objectContaining({
        body: expect.stringContaining("shopId: 123, itemId: 456"),
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(
            /^SHA256 Credential=test-app, Timestamp=\d+, Signature=[0-9a-f]{64}$/,
          ),
        }),
        redirect: "error",
      }),
    );
  });

  it("leaves fields empty when Shopee only returns a verification page and has no API credentials", async () => {
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_APP_ID", "");
    const product = new URL("https://shopee.vn/product/123/456");
    const url = new URL("https://shopee.vn/verify");
    readPage.mockResolvedValueOnce({
      urls: [product, url],
      url,
      body: '<meta property="og:title" content="Shopee"><meta property="og:image" content="/logo.jpg">',
    });
    await expect(lookupProductMetadata(product, signal)).resolves.toEqual({});
  });

  it("ignores a generic Shopee title on a product URL that serves a challenge", async () => {
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_APP_ID", "");
    const url = new URL("https://shopee.vn/product/123/456");
    readPage.mockResolvedValueOnce({
      urls: [url],
      url,
      body: '<meta property="og:title" content="Shopee Việt Nam">',
    });
    await expect(lookupProductMetadata(url, signal)).resolves.toEqual({});
  });

  it("suggests a title and public product image from a pasted Shopee URL when the page is unavailable", async () => {
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_APP_ID", "");
    const url = new URL(
      "https://shopee.vn/Xpanse-W902-ghế-công-thái-học-i.1291239413.50054889745?image_ids=cn-11134207-820l4-mmbfzer4voxvfc",
    );
    readPage.mockResolvedValueOnce({ urls: [url], url });
    await expect(lookupProductMetadata(url, signal)).resolves.toEqual({
      title: "Xpanse W902 ghế công thái học",
      image:
        "https://down-vn.img.susercontent.com/file/cn-11134207-820l4-mmbfzer4voxvfc",
    });
  });

  it("ignores an image URL supplied in place of a Shopee image ID", async () => {
    vi.stubEnv("LINKTREE_SHOPEE_AFFILIATE_APP_ID", "");
    const url = new URL(
      "https://shopee.vn/chair-i.123.456?image_ids=https://example.com/image.jpg",
    );
    readPage.mockResolvedValueOnce({ urls: [url], url });
    await expect(lookupProductMetadata(url, signal)).resolves.toEqual({
      title: "chair",
    });
  });
});

describe("public storefront addresses", () => {
  it.each([
    "http://127.0.0.1",
    "http://[::1]",
    "http://localhost",
    "http://router.home.arpa",
    "https://user:pass@store.example",
    "https://store.example:8080",
    "file:///products/hat",
  ])("rejects %s", (url) => expect(publicHttpUrl(url)).toBeNull());

  it.each([
    "10.0.0.8",
    "169.254.169.254",
    "100.64.0.1",
    "192.168.10.6",
    "::ffff:127.0.0.1",
    "fc00::1",
    "2002::1",
  ])("rejects non-public DNS address %s", (address) =>
    expect(isPublicAddress(address)).toBe(false),
  );

  it.each(["1.1.1.1", "2606:4700:4700::1111"])(
    "accepts public DNS address %s",
    (address) => expect(isPublicAddress(address)).toBe(true),
  );
});
