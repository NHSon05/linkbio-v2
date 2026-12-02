import { Parser } from "htmlparser2";
import { publicHttpUrl } from "./public-page";

const marketplaces = new Set([
  "amazon.com",
  "amazon.ca",
  "amazon.com.mx",
  "amazon.com.br",
  "amazon.co.uk",
  "amazon.de",
  "amazon.fr",
  "amazon.it",
  "amazon.es",
  "amazon.nl",
  "amazon.se",
  "amazon.pl",
  "amazon.com.be",
  "amazon.ie",
  "amazon.in",
  "amazon.ae",
  "amazon.sa",
  "amazon.com.tr",
  "amazon.eg",
  "amazon.co.jp",
  "amazon.com.au",
  "amazon.sg",
]);

export function amazonProduct(url: URL) {
  const marketplace = url.hostname
    .replace(/^(?:www|m|smile)\./, "")
    .replace(/\.$/, "");
  if (!marketplaces.has(marketplace)) return;

  const detail = /^\/(?:([^/]+)\/)?dp\/([a-z0-9]{10})(?:\/|$)/i.exec(
    url.pathname,
  );
  const legacy =
    /^\/(?:gp\/(?:product|aw\/d)|exec\/obidos\/asin)\/([a-z0-9]{10})(?:\/|$)/i.exec(
      url.pathname,
    );
  const asin = (detail?.[2] ?? legacy?.[1])?.toUpperCase();
  if (!asin) return;

  return {
    url: new URL(`https://www.${marketplace}/dp/${asin}`),
    titleSlug: detail?.[1],
  };
}

export function amazonSlugTitle(slug: string | undefined) {
  if (!slug) return;
  try {
    return decodeURIComponent(slug).replace(/-+/g, " ");
  } catch {
    return;
  }
}

function dynamicImage(value: string | undefined, base: URL) {
  if (!value) return;
  try {
    const sizes: unknown = JSON.parse(value);
    if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) return;
    let best: string | undefined;
    let area = 0;
    for (const [source, size] of Object.entries(sizes)) {
      if (
        !Array.isArray(size) ||
        size.length !== 2 ||
        !size.every(
          (dimension) => Number.isSafeInteger(dimension) && dimension > 0,
        )
      )
        continue;
      const candidate = publicHttpUrl(source, base)?.href;
      const candidateArea = size[0] * size[1];
      if (candidate && candidateArea > area) {
        best = candidate;
        area = candidateArea;
      }
    }
    return best;
  } catch {
    return;
  }
}

/** The product heading and primary gallery image in Amazon's public detail HTML. */
export function amazonPageMetadata(html: string, base: URL) {
  let title = "";
  let titleDepth = 0;
  let image: string | undefined;
  const parser = new Parser({
    onopentag(tag, attributes) {
      const { id, src } = attributes;
      if (titleDepth || id === "productTitle") titleDepth++;
      if (
        tag !== "img" ||
        !["landingImage", "imgBlkFront", "ebooksImgBlkFront"].includes(id)
      )
        return;

      const hiRes = attributes["data-old-hires"];
      image ??=
        (hiRes ? publicHttpUrl(hiRes, base)?.href : undefined) ??
        dynamicImage(attributes["data-a-dynamic-image"], base) ??
        (src ? publicHttpUrl(src, base)?.href : undefined);
    },
    ontext(text) {
      if (titleDepth) title += text;
    },
    onclosetag() {
      if (titleDepth) titleDepth--;
    },
  });
  parser.end(html);
  return { title: title.trim(), image };
}
