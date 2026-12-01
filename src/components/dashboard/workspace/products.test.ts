import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { flatElements } from "@/lib/schemas/page-v2";
import { toV2, type PageView } from "@/lib/schemas/to-v2";
import { attachProduct } from "./products";

const product = (id: string) => ({
  id,
  name: "P " + id,
  url: "https://shop.vn/" + id,
});

describe("attachProduct", () => {
  it("does not add a second product grid when the grid sits inside a collection", () => {
    const site = toV2({
      schemaVersion: 2,
      presetId: "classic",
      styleId: "light",
      profile: { title: "Shop" },
      elements: [
        {
          id: "c",
          type: "collection",
          props: { layout: "list" },
          children: [{ id: "g", type: "product-grid" }],
        },
      ],
    }) as unknown as PageView;
    attachProduct(site, product("p1") as never, "");
    attachProduct(site, product("p2") as never, "");
    expect(
      flatElements(site.elements).filter((e) => e.type === "product-grid"),
    ).toHaveLength(1);
  });
});
