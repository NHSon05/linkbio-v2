import {
  CircleUserRound,
  Dumbbell,
  Globe,
  HelpCircle,
  Home,
  Shirt,
  Tag,
  TrafficCone,
} from "lucide-react";
import { describe, expect, it } from "vitest";
import {
  NICHE_COLOR_CLASSES,
  nicheColorClass,
  nicheIcon,
  normalizeNiche,
  parseNiche,
  resolveNiche,
} from "./niche";

describe("niche", () => {
  it("normalizes missing or blank niches to Unknown", () => {
    expect(normalizeNiche(null)).toBe("Unknown");
    expect(normalizeNiche(undefined)).toBe("Unknown");
    expect(normalizeNiche("  ")).toBe("Unknown");
    expect(normalizeNiche(3)).toBe("Unknown");
    expect(normalizeNiche("Pet")).toBe("Pet");
  });

  it("parses RPC rows defensively", () => {
    expect(parseNiche({})).toEqual({
      niche: "Unknown",
      niche_label: null,
      niche_color: null,
    });
    expect(
      parseNiche({
        niche: "Home",
        niche_label: "Nhà cửa",
        niche_color: "emerald",
      }),
    ).toEqual({
      niche: "Home",
      niche_label: "Nhà cửa",
      niche_color: "emerald",
    });
    expect(
      parseNiche({ niche: "Home", niche_label: 1, niche_color: "" }),
    ).toEqual({
      niche: "Home",
      niche_label: null,
      niche_color: null,
    });
  });

  it("maps palette keys to EOS-SOFT's classes, stone otherwise", () => {
    expect(nicheColorClass("violet")).toBe(
      "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400",
    );
    expect(nicheColorClass(null)).toBe(NICHE_COLOR_CLASSES.stone);
    expect(nicheColorClass("purple")).toBe(NICHE_COLOR_CLASSES.stone);
    expect(nicheColorClass("toString")).toBe(NICHE_COLOR_CLASSES.stone);
  });

  it("maps the original niches to their icons, a tag otherwise", () => {
    expect(nicheIcon("Home")).toBe(Home);
    expect(nicheIcon("Fitness")).toBe(Dumbbell);
    expect(nicheIcon("Beauty")).toBe(CircleUserRound);
    expect(nicheIcon("Traffic")).toBe(TrafficCone);
    expect(nicheIcon("AI Fashion")).toBe(Shirt);
    expect(nicheIcon("General")).toBe(Globe);
    expect(nicheIcon("Unknown")).toBe(HelpCircle);
    expect(nicheIcon("Traffic Blogb")).toBe(Tag);
    expect(nicheIcon("constructor")).toBe(Tag);
  });

  it("resolves label = niche_label ?? niche", () => {
    expect(
      resolveNiche({
        niche: "Pet",
        niche_label: "Thú cưng",
        niche_color: "cyan",
      }),
    ).toMatchObject({
      value: "Pet",
      label: "Thú cưng",
      className: NICHE_COLOR_CLASSES.cyan,
    });
    expect(
      resolveNiche({ niche: "Pet", niche_label: null, niche_color: null }),
    ).toMatchObject({
      label: "Pet",
      className: NICHE_COLOR_CLASSES.stone,
    });
    expect(resolveNiche({})).toMatchObject({
      value: "Unknown",
      label: "Unknown",
      icon: HelpCircle,
    });
  });
});
