import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";
import { Design, setHeaderLayout } from "./design";

const draft = () =>
  pageViewFromConfig(
    {
      schemaVersion: 2,
      presetId: "classic",
      styleId: "dark",
      profile: { title: "Shop" },
      elements: [
        { id: "p", type: "profile", props: {} },
        { id: "t", type: "text", props: { text: "Hi" } },
      ],
    },
    "shop",
  );
const profileProps = (d: PageView) =>
  d.elements.find((e) => e.type === "profile")!.props;

describe("Design: Thiết kế header", () => {
  it("writes the layout on the profile element; classic removes it", () => {
    const d = draft();
    expect(setHeaderLayout(d, "hero")).toBe(true);
    expect(profileProps(d)).toEqual({ headerLayout: "hero" });
    setHeaderLayout(d, "classic");
    expect(profileProps(d)).toEqual({});
  });

  it("does nothing on a page without a profile element", () => {
    const d = draft();
    d.elements = d.elements.filter((e) => e.type !== "profile");
    const before = JSON.stringify(d);
    expect(setHeaderLayout(d, "burst")).toBe(false);
    expect(JSON.stringify(d)).toBe(before);
  });

  it("shows the layouts as a labelled radio group with the current one checked", () => {
    const d = draft();
    setHeaderLayout(d, "hero");
    const html = renderToStaticMarkup(
      <Design draft={d} update={() => {}} locked={false} />,
    );
    expect(html).toContain("Thiết kế header");
    expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Bố cục header"/);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>.*?Hero</);
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>.*?Classic</);
    // One font control: the old select is gone.
    expect(html).not.toContain('aria-label="Font"');
  });
});
