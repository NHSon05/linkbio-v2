import { safeUrl } from "@/lib/renderer/blocks";
import { flatElements } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";

export type WorkspaceCard = ReturnType<typeof workspaceCard>;

export function workspaceCard(
  slug: string,
  site: PageView | null,
  published: boolean,
) {
  const elements = flatElements(
    site?.elements.filter((element) => element.visible) ?? [],
  );
  const links = elements.reduce((count, element) => {
    if (!element.visible) return count;
    if (element.type === "carousel")
      return (
        count +
        (element.props.items ?? []).filter((item) => safeUrl(item.url)).length
      );
    return (
      count + ("url" in element.props && safeUrl(element.props.url) ? 1 : 0)
    );
  }, 0);

  return {
    slug,
    title: site?.profile.title.trim() || slug,
    image: safeUrl(site?.profile.cover) ?? safeUrl(site?.profile.avatar),
    links,
    hasShop:
      site?.catalog?.products.some((product) => product.visible !== false) ??
      false,
    published,
  };
}
