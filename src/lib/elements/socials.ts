/**
 * The social quick-add: per platform, a username/handle (or phone, email, link) → the URL stored in
 * `profile.socials[].url`. Strict allowlists; a pasted link is accepted only on the platform's own host and is
 * rebuilt from the handle, so the stored URL is always one we built.
 */
import { EMAIL, safeUrl } from "@/lib/renderer/blocks";

type Kind = "handle" | "phone" | "email" | "url";
export type Platform = {
  type: string;
  name: string;
  kind: Kind;
  /** The input's label (ends with * as it is required). */
  label: string;
  example: string;
  /** Allowed characters and length, said in Vietnamese when the input breaks it. */
  rule: string;
  /** Valid handle/number/address (after "@" and separators are stripped). */
  pattern?: RegExp;
  /** Hosts a pasted link may use (www. and m. stripped), and the path that holds the handle. */
  hosts?: string[];
  path?: RegExp;
  build?: (value: string) => string;
};

const handle = (
  type: string,
  name: string,
  pattern: RegExp,
  rule: string,
  hosts: string[],
  path: RegExp,
  build: (u: string) => string,
): Platform => ({
  type,
  name,
  kind: "handle",
  label: `Nhập tên người dùng ${name}*`,
  example: `Ví dụ: @tennguoidung`,
  rule,
  pattern,
  hosts,
  path,
  build,
});
const phone = (type: string, name: string, host: string, rule: string) => ({
  type,
  name,
  kind: "phone" as const,
  label: `Nhập số điện thoại ${name}*`,
  example: "Ví dụ: +84 912 345 678",
  rule,
  hosts: [host],
  path: /^\/(\d+)\/?$/,
});

/** Platforms in the quick-add row order: Instagram, TikTok, WhatsApp, Email first. Types match social-icons.tsx. */
export const PLATFORMS: Platform[] = [
  handle(
    "instagram",
    "Instagram",
    /^[A-Za-z0-9._]{1,30}$/,
    "Tên người dùng Instagram chỉ gồm chữ không dấu, số, dấu chấm và gạch dưới, tối đa 30 ký tự.",
    ["instagram.com"],
    /^\/([^/]+)\/?$/,
    (u) => `https://www.instagram.com/${u}`,
  ),
  handle(
    "tiktok",
    "TikTok",
    /^[A-Za-z0-9._]{2,24}$/,
    "Tên người dùng TikTok gồm 2–24 ký tự: chữ không dấu, số, dấu chấm và gạch dưới.",
    ["tiktok.com"],
    /^\/@([^/]+)\/?$/,
    (u) => `https://www.tiktok.com/@${u}`,
  ),
  {
    ...phone(
      "whatsapp",
      "WhatsApp",
      "wa.me",
      "Nhập số điện thoại kèm mã quốc gia (8–15 chữ số), ví dụ +84 912 345 678.",
    ),
    pattern: /^[1-9]\d{7,14}$/,
    build: (d) => `https://wa.me/${d}`,
  },
  {
    type: "email",
    name: "Email",
    kind: "email",
    label: "Nhập địa chỉ email*",
    example: "Ví dụ: ten@email.com",
    rule: "Nhập một địa chỉ email hợp lệ, ví dụ ten@email.com.",
    pattern: EMAIL,
    build: (a) => `mailto:${a}`,
  },
  handle(
    "facebook",
    "Facebook",
    /^[A-Za-z0-9.]{5,50}$/,
    "Tên người dùng Facebook gồm 5–50 ký tự: chữ không dấu, số và dấu chấm.",
    ["facebook.com", "fb.com"],
    /^\/([^/]+)\/?$/,
    (u) => `https://www.facebook.com/${u}`,
  ),
  handle(
    "youtube",
    "YouTube",
    /^[A-Za-z0-9._-]{3,30}$/,
    "Tên kênh YouTube (handle) gồm 3–30 ký tự: chữ không dấu, số, dấu chấm, gạch dưới và gạch ngang.",
    ["youtube.com"],
    /^\/@([^/]+)\/?$/,
    (u) => `https://www.youtube.com/@${u}`,
  ),
  handle(
    "twitter",
    "X",
    /^[A-Za-z0-9_]{1,15}$/,
    "Tên người dùng X gồm tối đa 15 ký tự: chữ không dấu, số và gạch dưới.",
    ["x.com", "twitter.com"],
    /^\/([^/]+)\/?$/,
    (u) => `https://x.com/${u}`,
  ),
  {
    ...phone(
      "zalo",
      "Zalo",
      "zalo.me",
      "Nhập số điện thoại Zalo (9–15 chữ số), ví dụ 0912 345 678.",
    ),
    pattern: /^\d{9,15}$/,
    build: (d) => `https://zalo.me/${d}`,
  },
  {
    type: "spotify",
    name: "Spotify",
    kind: "url",
    label: "Dán liên kết Spotify*",
    example: "Ví dụ: https://open.spotify.com/artist/…",
    rule: "Dán liên kết open.spotify.com tới nghệ sĩ, người dùng, playlist hoặc podcast.",
    hosts: ["open.spotify.com"],
    path: /^\/(?:artist|user|playlist|show)\/[A-Za-z0-9]{1,64}\/?$/,
  },
  {
    type: "website",
    name: "Website",
    kind: "url",
    label: "Dán liên kết website*",
    example: "Ví dụ: https://tenban.vn",
    rule: "Nhập liên kết http(s) đầy đủ, ví dụ https://tenban.vn.",
  },
];

/** The platform of a stored social `type`; unknown types edit like a website link. */
export const platformOf = (type: string): Platform =>
  PLATFORMS.find((p) => p.type === type) ?? {
    ...PLATFORMS[PLATFORMS.length - 1],
    type,
    name: type,
  };

/** The input parsed as a link (with or without https://), or null when it is not one. */
function asUrl(value: string) {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : "https://" + value,
    );
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}
const host = (url: URL) => url.hostname.replace(/^(www\.|m\.)/, "");

/** The handle/number/address in a pasted link of the platform's own host, else null. */
function fromLink(p: Platform, value: string): string | null {
  const url = asUrl(value);
  if (!url || !p.hosts?.includes(host(url))) return null;
  return url.pathname.match(p.path!)?.[1] ?? null;
}

const digits = (v: string) => v.replace(/[\s().-]/g, "").replace(/^\+/, "");

/**
 * The URL to store for `input` on platform `p`, or an error message (Vietnamese). Empty input = error "" (the
 * dialog keeps Add disabled without showing a message).
 */
export function socialUrl(
  p: Platform,
  input: string,
): { url: string } | { error: string } {
  const value = input.trim();
  if (!value) return { error: "" };
  if (p.kind === "url") {
    const url = /^https?:\/\//i.test(value) ? safeUrl(value) : undefined;
    if (!url || url.length > 2048) return { error: p.rule };
    if (!p.hosts) return { url };
    const parsed = new URL(url);
    return p.hosts.includes(host(parsed)) && p.path!.test(parsed.pathname)
      ? { url: `https://${parsed.hostname}${parsed.pathname}` }
      : { error: p.rule };
  }
  let v: string | null;
  if (p.kind === "email") v = value.replace(/^mailto:/i, "");
  else if (value.includes("/")) {
    v = fromLink(p, value);
    if (v === null)
      return {
        error: `Dán liên kết ${p.name} hoặc chỉ nhập ${p.kind === "phone" ? "số điện thoại" : "tên người dùng"}.`,
      };
  } else v = p.kind === "phone" ? digits(value) : value.replace(/^@/, "");
  if (p.kind === "email" && v.length > 254) return { error: p.rule };
  return p.pattern!.test(v) ? { url: p.build!(v) } : { error: p.rule };
}

/** What the dialog shows to edit a stored URL: the handle/number/address, or the link itself. */
export function socialInput(p: Platform, url: string): string {
  if (p.kind === "email") return url.replace(/^mailto:/, "");
  if (p.kind === "url") return url;
  const v = fromLink(p, url);
  return v === null ? url : p.kind === "handle" ? "@" + v : v;
}
