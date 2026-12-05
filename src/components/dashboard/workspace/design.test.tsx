import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(dashboard)/actions", () => ({ uploadImage: vi.fn() }));

import { pageViewFromConfig, type PageView } from "@/lib/schemas/to-v2";
import { Design, designRows, pickStyle, setHeaderLayout } from "./design";
import { FONTS, resolveStyle } from "@/lib/schemas/page-v2";
import { PLATFORMS } from "@/lib/elements/socials";
import { parseSocial, socialRowTypes, writeSocial } from "./social-links";
import {
  ButtonsScreen,
  ColorsScreen,
  HeaderScreen,
  ROUNDNESS,
  TextScreen,
  ThemeScreen,
  WallpaperScreen,
  effectiveColors,
  isCustom,
  roundnessOf,
  setRoundness,
  type Roundness,
} from "./design/screens";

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
      wallpaper: "Màu",
      buttons: "Đặc · Viên thuốc",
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
      buttonStyle: "glass",
      buttonShadow: "hard",
      buttonText: "#333333",
      text: "#444444",
      title: "#555555",
      titleFont: "Manrope",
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

  it("offers Lá xanh and resolves its cover header without rewriting the profile", () => {
    const d = draft();
    const elements = structuredClone(d.elements);
    pickStyle(d, "sage");
    expect(d.elements).toEqual(elements);
    expect(values(d)).toMatchObject({ theme: "Lá xanh", header: "Ảnh bìa" });
    expect(
      renderToStaticMarkup(
        <ThemeScreen draft={d} update={() => {}} locked={false} />,
      ),
    ).toMatch(/<button[^>]*aria-pressed="true"[^>]*>.*?Lá xanh<\/button>/);

    setHeaderLayout(d, "classic");
    expect(profileProps(d)).toEqual({ headerLayout: "classic" });
    expect(values(d).header).toBe("Classic");
    setHeaderLayout(d, "cover");
    expect(profileProps(d)).toEqual({});
    expect(values(d).header).toBe("Ảnh bìa");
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

  it("does not offer Ảnh bìa, and checks nothing on a page that still uses it", () => {
    const d = draft();
    setHeaderLayout(d, "cover");
    const html = renderToStaticMarkup(
      <HeaderScreen draft={d} update={() => {}} locked={false} />,
    );
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).not.toContain("Ảnh bìa");
    expect(html).not.toContain('aria-checked="true"');
  });
});

/** Depth-first search of a rendered element tree (host and component elements, without calling components). */
function find(
  node: ReactNode,
  match: (el: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, match);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return undefined;
  if (match(node)) return node;
  return find(node.props.children as ReactNode, match);
}
/** Runs a hook-free component element and returns what it renders. */
const expand = (el: ReactElement<Record<string, unknown>>) =>
  (el.type as (props: Record<string, unknown>) => ReactNode)(el.props);

describe("Design: Header profile fields", () => {
  const live = () => {
    const d = draft();
    const update = (fn: (x: PageView) => void) => fn(d);
    return { d, props: { draft: d, update, locked: false } };
  };

  it("renders avatar, name, bio, socials and the title font and colour", () => {
    const { d, props } = live();
    d.profile.subtitle = "Xin chào";
    const html = renderToStaticMarkup(<HeaderScreen {...props} />);
    for (const label of [
      "Ảnh đại diện",
      "Mạng xã hội",
      "Phông chữ tiêu đề riêng",
      "Màu tiêu đề",
    ])
      expect(html).toContain(label);
    expect(html).toMatch(/<label[^>]*for="header-title"[^>]*>Tên<\/label>/);
    expect(html).toMatch(/<input[^>]*id="header-title"[^>]*value="Shop"/);
    expect(html).toMatch(/<label[^>]*for="header-bio"[^>]*>Bio<\/label>/);
    expect(html).toMatch(
      /<textarea[^>]*id="header-bio"[^>]*>Xin chào<\/textarea>/,
    );
    expect(html).toContain('aria-label="Instagram URL"');
    expect(html).not.toContain('type="url"'); // avatar is upload only
  });

  it("editing Tên and Bio updates the profile", () => {
    const { d, props } = live();
    const tree = HeaderScreen(props);
    const title = find(tree, (el) => el.props.id === "header-title")!;
    (title.props.onChange as (e: unknown) => void)({
      target: { value: "Shop mới" },
    });
    expect(d.profile.title).toBe("Shop mới");
    const bio = find(tree, (el) => el.props.id === "header-bio")!;
    (bio.props.onChange as (e: unknown) => void)({ target: { value: "a\nb" } });
    expect(d.profile.subtitle).toBe("a b");
  });

  it("title font and colour set in Header show in the Text screen", () => {
    const { d, props } = live();
    const fields = () =>
      expand(
        find(
          HeaderScreen(props),
          (el) =>
            typeof el.type === "function" &&
            (el.type as { name: string }).name === "TitleStyleFields",
        )!,
      );
    const toggle = find(fields(), (el) => el.props.id === "theme-alt-title")!;
    (toggle.props.onCheckedChange as (on: boolean) => void)(true);
    const font = find(fields(), (el) => el.props.id === "theme-title-font")!;
    (font.props.onChange as (f: string) => void)(FONTS[3]);
    const color = find(fields(), (el) => el.props.k === "title")!;
    const chip = expand(color) as ReactElement<{ set: (v: string) => void }>;
    chip.props.set("#123456");
    expect(d.style).toMatchObject({ titleFont: FONTS[3], title: "#123456" });
    const text = renderToStaticMarkup(<TextScreen {...props} />);
    expect(text).toMatch(
      /id="theme-alt-title"[^>]*aria-checked="true"|aria-checked="true"[^>]*id="theme-alt-title"/,
    );
    // The title font select shows the chosen font (its trigger draws in it).
    expect(text).toMatch(
      new RegExp(
        `id="theme-title-font"[^>]*style="font-family:[^"]*${FONTS[3]}`,
      ),
    );
    expect(text).toContain('value="#123456"');
  });

  it("viewers get disabled profile controls", () => {
    const { props } = live();
    const html = renderToStaticMarkup(<HeaderScreen {...props} locked />);
    expect(html).toMatch(/<input[^>]*id="header-title"[^>]*disabled/);
    expect(html).toMatch(/<textarea[^>]*id="header-bio"[^>]*disabled/);
    expect(html).toMatch(/<input[^>]*aria-label="Instagram URL"[^>]*disabled/);
    expect(html).not.toContain("Thêm mạng xã hội");
  });
});

describe("Design: Header social rows", () => {
  const live = () => {
    const d = draft();
    return {
      d,
      props: {
        draft: d,
        update: (fn: (x: PageView) => void) => fn(d),
        locked: false,
      },
    };
  };
  const instagram = (d: PageView) =>
    d.profile.socials.find((s) => s.type === "instagram")?.url;

  it("shows Instagram, TikTok and Facebook rows without links, then the add button", () => {
    const { props } = live();
    expect(socialRowTypes([]).sort()).toEqual([
      "facebook",
      "instagram",
      "tiktok",
    ]);
    const html = renderToStaticMarkup(<HeaderScreen {...props} />);
    for (const name of ["Instagram", "TikTok", "Facebook"]) {
      expect(html).toMatch(
        new RegExp(`<input[^>]*aria-label="${name} URL"[^>]*value=""`),
      );
      expect(html).toContain(`aria-label="Xóa ${name}"`); // every row has X
    }
    expect(html).toContain("Thêm mạng xã hội");
    expect(html).not.toContain('aria-label="Thêm biểu tượng mạng xã hội"'); // no icon row
  });

  it('"@son" in Instagram saves the normalized URL; clearing it removes the link', () => {
    const { d } = live();
    const r = parseSocial(d.profile.socials, "instagram", "@son");
    expect(r).toEqual({ url: "https://www.instagram.com/son" });
    writeSocial(d, "instagram", (r as { url: string }).url);
    expect(instagram(d)).toBe("https://www.instagram.com/son");
    // The saved URL itself (what the input shows) parses back unchanged.
    expect(parseSocial(d.profile.socials, "instagram", instagram(d)!)).toEqual(
      r,
    );
    const html = renderToStaticMarkup(
      <HeaderScreen draft={d} update={() => {}} locked={false} />,
    );
    expect(html).toMatch(
      /aria-label="Instagram URL"[^>]*value="https:\/\/www.instagram.com\/son"/,
    );
    expect(html).toContain('aria-label="Xóa Instagram"');
    const cleared = parseSocial(d.profile.socials, "instagram", "  ");
    expect(cleared).toEqual({ url: null });
    writeSocial(d, "instagram", null);
    expect(instagram(d)).toBeUndefined();
    expect(socialRowTypes(d.profile.socials)).toContain("instagram"); // pinned row stays
  });

  it("an added platform gets its own row; a linked one keeps it", () => {
    const other = PLATFORMS.find(
      (p) => !["instagram", "tiktok", "facebook"].includes(p.type),
    )!;
    expect(socialRowTypes([])).not.toContain(other.type);
    expect(socialRowTypes([], [other.type])).toContain(other.type);
    expect(
      socialRowTypes([{ type: other.type, url: "https://x.test" }]),
    ).toContain(other.type);
    // Rows keep the platform list order.
    const rows = socialRowTypes([], [other.type]);
    const order = PLATFORMS.map((p) => p.type).filter((t) => rows.includes(t));
    expect(rows).toEqual(order);
  });

  it("X hides a row, even a pinned one, unless it still has a link", () => {
    expect(socialRowTypes([], [], ["tiktok"])).not.toContain("tiktok");
    expect(
      socialRowTypes(
        [{ type: "tiktok", url: "https://www.tiktok.com/@a" }],
        [],
        ["tiktok"],
      ),
    ).toContain("tiktok");
    expect(socialRowTypes([], ["tiktok"], ["tiktok"])).toContain("tiktok"); // picked again
  });

  it("invalid input returns an error and saves nothing", () => {
    const { d } = live();
    const before = JSON.stringify(d);
    const r = parseSocial(d.profile.socials, "instagram", "tên có dấu!");
    expect(r).toHaveProperty("error");
    expect((r as { error: string }).error).not.toBe("");
    expect(JSON.stringify(d)).toBe(before);
    expect(
      parseSocial(d.profile.socials, "instagram", "https://evil.test/son"),
    ).toHaveProperty("error");
  });

  it("a first link adds the social-links element so the icon shows", () => {
    const { d } = live();
    expect(d.elements.some((e) => e.type === "social-links")).toBe(false);
    writeSocial(d, "tiktok", "https://www.tiktok.com/@son");
    expect(d.elements.map((e) => e.type)).toEqual([
      "profile",
      "social-links",
      "text",
    ]);
  });
});

describe("Design: buttons, text and colours", () => {
  it("counts each new field as Tùy chỉnh", () => {
    for (const [k, v] of Object.entries({
      buttonStyle: "outline",
      buttonShadow: "soft",
      buttonText: "#000000",
      text: "#000000",
      title: "#000000",
      titleFont: "Inter",
    })) {
      const d = draft();
      expect(isCustom(d.style)).toBe(false);
      (d.style as Record<string, string>)[k] = v;
      expect(isCustom(d.style), k).toBe(true);
    }
  });

  it("roundness steps round-trip and map old radii to the nearest step", () => {
    for (const styleId of ["light", "dark", "bento"] as const)
      for (const step of Object.keys(ROUNDNESS) as Roundness[]) {
        const d = draft();
        d.styleId = styleId;
        setRoundness(d, step);
        expect(roundnessOf(resolveStyle(d)), `${styleId} ${step}`).toBe(step);
      }
    const at = (radius: number) => roundnessOf({ button: "rounded", radius });
    expect([0, 3, 5, 8, 13, 16, 22, 40].map(at)).toEqual([
      "square",
      "square",
      "slight",
      "slight",
      "round",
      "round",
      "round",
      "round",
    ]);
    expect(roundnessOf({ button: "pill", radius: 0 })).toBe("pill");
    // A step equal to the style's own value stores nothing.
    const d = draft(); // dark: pill, 24
    setRoundness(d, "pill");
    expect(d.style).toEqual({});
  });

  it("shows the effective colours, derived like the renderer when unset", () => {
    const d = draft(); // dark: #282828 background → light text
    expect(effectiveColors(d)).toMatchObject({
      text: "#F7F7F7",
      title: "#F7F7F7",
      buttonText: "#282828",
    });
    d.style.buttonStyle = "outline";
    expect(effectiveColors(d).buttonText).toBe("#CBD77E");
    d.style.title = "#123456";
    expect(effectiveColors(d).title).toBe("#123456");
  });

  it("renders the sub-screens with labelled controls", () => {
    const d = draft();
    const props = { draft: d, update: () => {}, locked: false };
    const buttons = renderToStaticMarkup(<ButtonsScreen {...props} />);
    expect(buttons).toMatch(/role="radio" aria-checked="true"[^>]*>.*?Đặc</);
    for (const name of ["Vuông", "Bo nhẹ", "Bo tròn", "Viên thuốc"])
      expect(buttons).toContain(`aria-label="${name}"`);
    for (const name of ["Không", "Nhẹ", "Đậm", "Cứng"])
      expect(buttons).toContain(`>${name}</button>`);
    expect(buttons).toContain("Màu chữ trên nút");
    const text = renderToStaticMarkup(<TextScreen {...props} />);
    expect(text).toContain("Phông chữ trang");
    expect(text).toContain("Phông chữ tiêu đề riêng");
    expect(text).not.toContain("Phông chữ tiêu đề<"); // second select only when on
    d.style.titleFont = "Inter";
    expect(renderToStaticMarkup(<TextScreen {...props} />)).toContain(
      "Phông chữ tiêu đề<",
    );
    const colors = renderToStaticMarkup(<ColorsScreen {...props} />);
    for (const label of ["Nền", "Nút", "Chữ trên nút", "Chữ trang", "Tiêu đề"])
      expect(colors).toContain(`>${label}</label>`);
    expect(colors).toContain('value="#F7F7F7"');
  });
});

describe("Design: Hình nền", () => {
  const screen = (d: PageView) =>
    renderToStaticMarkup(
      <WallpaperScreen draft={d} update={() => {}} locked={false} />,
    );

  it("offers the six wallpaper styles, Màu checked by default", () => {
    const out = screen(draft());
    for (const label of [
      "Màu",
      "Chuyển màu",
      "Làm mờ",
      "Họa tiết",
      "Ảnh",
      "Video",
    ])
      expect(out).toMatch(
        new RegExp(`<button[^>]*role="radio"[^>]*>.*?${label}</button>`),
      );
    expect(out).toMatch(/aria-checked="true"[^>]*>.*?Màu<\/button>/);
    expect(out).toContain("Hạt nhiễu");
    expect(out).toContain("Thêm lớp hạt mịn");
  });

  it("shows the gradient controls only for gradients", () => {
    expect(screen(draft())).not.toContain("Kiểu chuyển màu");
    const d = draft();
    d.style.wallpaper = { type: "gradient", preset: "lime" };
    const out = screen(d);
    expect(out).toContain("Kiểu chuyển màu");
    expect(out).toContain("Chuyển động");
    expect(out).toMatch(
      /aria-label="Xanh chanh"[^>]*aria-checked="true"|aria-checked="true"[^>]*aria-label="Xanh chanh"/,
    );
    d.style.wallpaper = { type: "gradient", from: "#112233" };
    expect(screen(d)).toContain("Màu bắt đầu");
    d.style.wallpaper = { type: "pattern" };
    expect(screen(d)).not.toContain("Kiểu chuyển màu");
  });

  it("shows the type in the menu row; a theme switch clears the wallpaper", () => {
    const d = draft();
    d.style.wallpaper = {
      type: "video",
      video: "https://cdn.example.com/a.mp4",
    };
    expect(designRows(d).wallpaper.value).toBe("Video");
    expect(isCustom(d.style)).toBe(true);
    pickStyle(d, "light");
    expect(d.style.wallpaper).toBeUndefined();
    expect(designRows(d).wallpaper.value).toBe("Màu");
  });
});
