import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";
import { Design, designRows, pickStyle, setHeaderLayout } from "./design";
import { HeaderScreen } from "./design/screens";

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
const values = (d: PageView) =>
  Object.fromEntries(
    Object.entries(designRows(d)).map(([k, r]) => [k, r.value]),
  );

describe("Design: menu rows", () => {
  it("shows each row's current value", () => {
    const d = draft();
    setHeaderLayout(d, "burst");
    d.style.spacing = "compact";
    expect(values(d)).toEqual({
      theme: "Tối",
      header: "Burst",
      wallpaper: "Màu nền",
      buttons: "Bo tròn · 24px",
      text: "Sora",
      colors: undefined,
      layout: "Gọn · Vừa",
    });
    const html = renderToStaticMarkup(
      <Design draft={d} update={() => {}} locked={false} />,
    );
    expect(html).toContain("Giao diện");
    expect(html).toContain("Tùy chỉnh");
    expect(html).toMatch(/<button[^>]*>.*?Chủ đề.*?Tối.*?<\/button>/);
  });

  it('shows "Tùy chỉnh" as the theme once a style-owned token is overridden', () => {
    const d = draft();
    d.style.fontSize = "lg";
    expect(designRows(d).theme.value).toBe("Tối");
    d.style.accent = "#ff0000";
    expect(designRows(d).theme.value).toBe("Tùy chỉnh");
  });

  it("picking a theme sets styleId and clears style overrides only", () => {
    const d = draft();
    Object.assign(d.style, {
      bg: "#000000",
      accent: "#111111",
      ink: "#222222",
      font: "Inter",
      radius: 3,
      button: "rounded",
      look: "bento",
      fontSize: "lg",
      spacing: "relaxed",
      width: "wide",
    });
    const elements = JSON.stringify(d.elements);
    pickStyle(d, "bento");
    expect(d.styleId).toBe("bento");
    expect(d.style).toEqual({
      fontSize: "lg",
      spacing: "relaxed",
      width: "wide",
    });
    expect(JSON.stringify(d.elements)).toBe(elements);
    expect(designRows(d).theme.value).toBe("Bento");
  });
});

describe("Design: Header", () => {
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
      <HeaderScreen draft={d} update={() => {}} locked={false} />,
    );
    expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Bố cục header"/);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>.*?Hero</);
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>.*?Classic</);
  });
});
