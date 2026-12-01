import { describe, expect, it } from "vitest";
import { safeMailto, safeUrl } from "@/lib/renderer/blocks";
import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import { PLATFORMS, platformOf, socialInput, socialUrl } from "./socials";

const url = (type: string, input: string) => {
  const r = socialUrl(platformOf(type), input);
  return "url" in r ? r.url : null;
};

describe("social quick-add: username → URL", () => {
  it("lists Instagram, TikTok, WhatsApp and Email first", () => {
    expect(PLATFORMS.slice(0, 4).map((p) => p.type)).toEqual([
      "instagram",
      "tiktok",
      "whatsapp",
      "email",
    ]);
  });

  it("builds each platform's URL from a handle, stripping a leading @", () => {
    expect(url("instagram", "@son.nguyen_")).toBe(
      "https://www.instagram.com/son.nguyen_",
    );
    expect(url("tiktok", "son")).toBe("https://www.tiktok.com/@son");
    expect(url("facebook", "son.nguyen")).toBe(
      "https://www.facebook.com/son.nguyen",
    );
    expect(url("youtube", "@son-tv")).toBe("https://www.youtube.com/@son-tv");
    expect(url("twitter", "son_vn")).toBe("https://x.com/son_vn");
    expect(url("whatsapp", "+84 912-345 678")).toBe(
      "https://wa.me/84912345678",
    );
    expect(url("email", "son@shop.vn")).toBe("mailto:son@shop.vn");
    expect(url("zalo", "0912 345 678")).toBe("https://zalo.me/0912345678");
    expect(url("website", "https://son.vn/a")).toBe("https://son.vn/a");
  });

  it("accepts a pasted link of the platform's own host and normalises it", () => {
    expect(url("instagram", "https://instagram.com/son/")).toBe(
      "https://www.instagram.com/son",
    );
    expect(url("instagram", "www.instagram.com/son?igsh=x")).toBe(
      "https://www.instagram.com/son",
    );
    expect(url("tiktok", "https://m.tiktok.com/@son")).toBe(
      "https://www.tiktok.com/@son",
    );
    expect(url("twitter", "https://twitter.com/son")).toBe("https://x.com/son");
    expect(url("whatsapp", "https://wa.me/84912345678")).toBe(
      "https://wa.me/84912345678",
    );
    expect(url("email", "mailto:son@shop.vn")).toBe("mailto:son@shop.vn");
    expect(url("spotify", "https://open.spotify.com/artist/abc123?si=x")).toBe(
      "https://open.spotify.com/artist/abc123",
    );
  });

  it("rejects bad characters, lengths, other hosts and unsafe input", () => {
    for (const [type, input] of [
      ["instagram", "son nguyen"],
      ["instagram", "a".repeat(31)],
      ["instagram", "https://evil.com/son"],
      ["instagram", "https://instagram.com/p/abc"],
      ["instagram", "javascript:alert(1)"],
      ["instagram", "https://user:pw@instagram.com/son"],
      ["tiktok", "a"],
      ["facebook", "son"],
      ["twitter", "a".repeat(16)],
      ["youtube", "<script>"],
      ["whatsapp", "0912"],
      ["whatsapp", "+84 abc"],
      ["email", "son"],
      ["email", "son@shop.vn?bcc=x@y.vn"],
      ["email", "son@shop.vn\r\nbcc:x@y.vn"],
      ["email", "a@b@c.vn"],
      ["spotify", "https://evil.com/artist/x"],
      ["website", "javascript:alert(1)"],
      ["website", "son.vn"],
    ])
      expect(url(type, input), `${type}: ${input}`).toBeNull();
    const empty = socialUrl(platformOf("instagram"), "  ");
    expect(empty).toEqual({ error: "" });
    const bad = socialUrl(platformOf("instagram"), "son nguyen");
    expect("error" in bad && bad.error).toMatch(/Instagram/);
  });

  it("shows the stored URL back as the handle to edit", () => {
    expect(
      socialInput(platformOf("instagram"), "https://www.instagram.com/son"),
    ).toBe("@son");
    expect(socialInput(platformOf("email"), "mailto:a@b.vn")).toBe("a@b.vn");
    expect(socialInput(platformOf("whatsapp"), "https://wa.me/849")).toBe(
      "849",
    );
    // Older free-form links stay as they are.
    expect(
      socialInput(platformOf("instagram"), "https://instagram.com/p/x"),
    ).toBe("https://instagram.com/p/x");
    expect(platformOf("linkedin")).toMatchObject({
      type: "linkedin",
      kind: "url",
    });
  });
});

describe("mailto: only for the email social", () => {
  const page = (socials: object[], elements: object[] = []) =>
    PageConfigV2Schema.safeParse({
      schemaVersion: 2,
      presetId: "classic",
      styleId: "light",
      profile: { title: "T", socials },
      elements,
    }).success;

  it("accepts mailto:a@b.vn for the email social", () => {
    expect(safeMailto("mailto:a@b.vn")).toBe("mailto:a@b.vn");
    expect(page([{ type: "email", url: "mailto:a@b.vn" }])).toBe(true);
  });

  it("rejects mailto: in other socials, buttons and images; safeUrl stays http(s)-only", () => {
    expect(safeUrl("mailto:a@b.vn")).toBeUndefined();
    expect(page([{ type: "website", url: "mailto:a@b.vn" }])).toBe(false);
    expect(page([{ type: "instagram", url: "mailto:a@b.vn" }])).toBe(false);
    expect(
      page([], [{ id: "b", type: "button", props: { url: "mailto:a@b.vn" } }]),
    ).toBe(false);
    expect(
      page([], [{ id: "i", type: "image", props: { src: "mailto:a@b.vn" } }]),
    ).toBe(false);
  });

  it("rejects header injection, CR/LF and odd forms even for the email social", () => {
    for (const v of [
      "mailto:a@b.vn?bcc=x@y.vn",
      "mailto:a@b.vn?subject=hi",
      "mailto:a@b.vn\r\nbcc:x@y.vn",
      "mailto:a@b.vn\n",
      "mailto:a@b.vn,c@d.vn",
      "mailto:",
      "MAILTO:a@b.vn",
      "mailto:%61@b.vn",
      "mailto:a@b.vn#x",
      "javascript:alert(1)",
    ]) {
      expect(safeMailto(v), JSON.stringify(v)).toBeUndefined();
      expect(page([{ type: "email", url: v }]), JSON.stringify(v)).toBe(false);
    }
  });
});
