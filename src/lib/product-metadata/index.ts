import "server-only";
import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";
import { amazonPageMetadata, amazonProduct, amazonSlugTitle } from "./amazon";
import { publicHttpUrl, readPublicPage } from "./public-page";

export type ProductMetadata = { title?: string; image?: string };

function metadata(title: unknown, image: unknown, base: URL): ProductMetadata {
  return {
    title:
      typeof title === "string"
        ? title.trim().replace(/\s+/g, " ").slice(0, 300) || undefined
        : undefined,
    image:
      typeof image === "string" ? publicHttpUrl(image, base)?.href : undefined,
  };
}

function openGraphMetadata(
  html: string,
  url: URL,
  store?: "amazon" | "shopee",
): ProductMetadata {
  const tags = new Map<string, string>();
  const parser = new Parser({
    onopentag(tag, { property, name, content }) {
      const key = (property || name)?.toLowerCase();
      if (tag === "meta" && key && content?.trim() && !tags.has(key))
        tags.set(key, content);
    },
  });
  parser.end(html);
  const title = tags.get("og:title") ?? tags.get("twitter:title");
  const image = [
    "og:image:secure_url",
    "og:image",
    "og:image:url",
    "twitter:image",
  ]
    .map((name) => tags.get(name))
    .find((value) => value && publicHttpUrl(value, url));
  if (
    tags.get("og:type") !== "product" &&
    (store === "amazon" || (store === "shopee" && !(title && image)))
  )
    return {};
  return metadata(title, image, url);
}

function shopifyProductUrl(url: URL) {
  const match = url.pathname.match(
    /^((?:\/[^/]+)?)(?:\/collections\/[^/]+)?\/products\/([^/]+)\/?$/,
  );
  if (!match) return null;
  return new URL(`${match[1]}/products/${match[2]}.js`, url.origin);
}

const shopeeProductPath =
  /^\/(?:product\/|([^/]+)[.-]i\.)(\d{1,19})[./](\d{1,19})\/?$/;

function shopeeProductIds(url: URL) {
  if (!/^(?:www\.|m\.)?shopee\.vn\.?$/.test(url.hostname)) return null;
  return url.pathname.match(shopeeProductPath)?.slice(2);
}

function shopeeLinkMetadata(url: URL): ProductMetadata {
  const slug = url.pathname.match(shopeeProductPath)?.[1];
  let title: string | undefined;
  try {
    if (slug) title = decodeURIComponent(slug).replace(/-+/g, " ");
  } catch {
    // A malformed URL slug can still carry a valid image ID.
  }
  const imageId = url.searchParams.get("image_ids")?.split(",", 1)[0];
  const image =
    imageId && /^[a-z0-9][a-z0-9-]{7,95}$/i.test(imageId)
      ? `https://down-vn.img.susercontent.com/file/${imageId}`
      : undefined;
  return metadata(title, image, url);
}

async function shopeeMetadata(
  url: URL,
  signal: AbortSignal,
): Promise<ProductMetadata> {
  const ids = shopeeProductIds(url);
  const appId = process.env.LINKTREE_SHOPEE_AFFILIATE_APP_ID;
  const secret = process.env.LINKTREE_SHOPEE_AFFILIATE_SECRET;
  if (!ids || !appId || !secret) return {};
  const [shopId, itemId] = ids;
  const body = JSON.stringify({
    query: `{ productOfferV2(shopId: ${shopId}, itemId: ${itemId}, limit: 1) { nodes { productName imageUrl } } }`,
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHash("sha256")
    .update(appId + timestamp + body + secret)
    .digest("hex");
  try {
    const response = await fetch(
      "https://open-api.affiliate.shopee.vn/graphql",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`,
        },
        body,
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (!response.ok) return {};
    const result = await response.json();
    const item = result?.data?.productOfferV2?.nodes?.[0];
    return metadata(item?.productName, item?.imageUrl, url);
  } catch {
    return {};
  }
}

export async function lookupProductMetadata(
  url: URL,
  signal: AbortSignal,
): Promise<ProductMetadata> {
  const requestedAmazon = amazonProduct(url);
  const page = await readPublicPage(
    requestedAmazon?.url ?? url,
    "text/html",
    AbortSignal.any([signal, AbortSignal.timeout(3500)]),
  );
  const amazon = page.urls.map(amazonProduct).findLast(Boolean);
  if (amazon) {
    const readMetadata = (response: typeof page): ProductMetadata => {
      const { body, url: resolvedUrl } = response;
      if (!body || amazonProduct(resolvedUrl)?.url.href !== amazon.url.href)
        return {};
      const details = amazonPageMetadata(body, resolvedUrl);
      if (details.title && details.image)
        return metadata(details.title, details.image, resolvedUrl);
      const preview = openGraphMetadata(body, resolvedUrl, "amazon");
      return metadata(
        details.title || preview.title,
        details.image ?? preview.image,
        resolvedUrl,
      );
    };

    let product = readMetadata(page);
    if (
      !signal.aborted &&
      !(product.title && product.image) &&
      !page.urls.some((address) => address.href === amazon.url.href)
    ) {
      const retry = await readPublicPage(
        amazon.url,
        "text/html",
        AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      );
      const details = readMetadata(retry);
      product = {
        title: product.title ?? details.title,
        image: product.image ?? details.image,
      };
    }
    const sameProduct = requestedAmazon?.url.href === amazon.url.href;
    return metadata(
      product.title ??
        amazonSlugTitle(
          amazon.titleSlug ??
            (sameProduct ? requestedAmazon?.titleSlug : undefined),
        ),
      product.image,
      amazon.url,
    );
  }

  const shopeeUrl = page.urls.find(shopeeProductIds);
  const isShopee = page.urls.some(({ hostname }) =>
    /(^|\.)shopee\.vn\.?$/.test(hostname),
  );
  // Shopee's shop, login and verification pages can have generic preview tags.
  const preview =
    page.body && (!isShopee || shopeeProductIds(page.url))
      ? openGraphMetadata(page.body, page.url, isShopee ? "shopee" : undefined)
      : {};
  if (preview.title && preview.image) return preview;

  const fallbackSignal = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
  if (shopeeUrl) {
    const product = await shopeeMetadata(shopeeUrl, fallbackSignal);
    const link = shopeeLinkMetadata(shopeeUrl);
    return {
      title: product.title ?? preview.title ?? link.title,
      image: product.image ?? preview.image ?? link.image,
    };
  }

  const shopifyUrl = shopifyProductUrl(page.url) ?? shopifyProductUrl(url);
  if (!shopifyUrl) return preview;
  const json = await readPublicPage(
    shopifyUrl,
    "application/json",
    fallbackSignal,
  );
  if (!json.body) return preview;
  try {
    const item = JSON.parse(json.body);
    const product = metadata(item?.title, item?.featured_image, json.url);
    return {
      title: product.title ?? preview.title,
      image: product.image ?? preview.image,
    };
  } catch {
    // Some stores with a /products/ URL do not serve Shopify's Product API.
    return preview;
  }
}
