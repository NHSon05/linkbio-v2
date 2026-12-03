import type { Block } from "@/lib/schemas/site";

/** A form field the block editor shows; `key` is the Block property it edits. */
export type BlockField = {
  key: "text" | "subtext" | "title" | "url" | "thumbnail" | "viewAll";
  label: string;
  kind: "text" | "textarea" | "url" | "image";
  placeholder?: string;
};

type BlockSpec = {
  label: string;
  hint?: string;
  fields: BlockField[];
  /** Content for a newly added block (id and type are added by the editor). */
  create: () => Partial<Block>;
};

/** Block types users can add and edit in v1. Other types in old data are rendered as nothing. */
export const BLOCK_SPECS: Record<string, BlockSpec> = {
  link: {
    label: "Nút liên kết",
    fields: [
      { key: "text", label: "Chữ trên nút", kind: "text" },
      { key: "url", label: "Liên kết", kind: "url", placeholder: "https://…" },
    ],
    create: () => ({ text: "Liên kết mới", url: "" }),
  },
  card: {
    label: "Thẻ nội dung",
    fields: [
      { key: "text", label: "Tiêu đề", kind: "text" },
      { key: "subtext", label: "Mô tả", kind: "textarea" },
      {
        key: "thumbnail",
        label: "Ảnh",
        kind: "image",
        placeholder: "https://…",
      },
      {
        key: "url",
        label: "Liên kết khi bấm",
        kind: "url",
        placeholder: "https://…",
      },
    ],
    create: () => ({ text: "Thẻ mới", subtext: "" }),
  },
  banner: {
    label: "Banner",
    fields: [
      { key: "text", label: "Tiêu đề lớn", kind: "text" },
      { key: "subtext", label: "Dòng phụ", kind: "text" },
      {
        key: "thumbnail",
        label: "Ảnh nền",
        kind: "image",
        placeholder: "https://…",
      },
      {
        key: "url",
        label: "Liên kết khi bấm",
        kind: "url",
        placeholder: "https://…",
      },
    ],
    create: () => ({ text: "Ưu đãi hôm nay", subtext: "" }),
  },
  video: {
    label: "Video",
    hint: "Dán link YouTube hoặc TikTok.",
    fields: [
      { key: "title", label: "Tiêu đề", kind: "text" },
      {
        key: "url",
        label: "Link video",
        kind: "url",
        placeholder: "https://youtube.com/watch?v=…",
      },
    ],
    create: () => ({ title: "Video mới", url: "" }),
  },
  shop: {
    label: "Cửa hàng",
    hint: "Hiển thị sản phẩm ở tab Sản phẩm affiliate.",
    fields: [
      { key: "title", label: "Tiêu đề", kind: "text" },
      {
        key: "viewAll",
        label: "Link “Xem tất cả”",
        kind: "url",
        placeholder: "https://…",
      },
    ],
    create: () => ({ title: "Sản phẩm của mình" }),
  },
  subscribe: {
    label: "Đăng ký nhận tin",
    hint: "Nút mở biểu mẫu của bạn (Google Form, Mailchimp…) ở tab mới. Linktree không lưu email nào.",
    fields: [
      { key: "title", label: "Tiêu đề", kind: "text" },
      { key: "subtext", label: "Mô tả", kind: "textarea" },
      { key: "text", label: "Chữ trên nút", kind: "text" },
      {
        key: "url",
        label: "Link biểu mẫu đăng ký",
        kind: "url",
        placeholder: "https://…",
      },
    ],
    create: () => ({
      title: "Nhận tin mới",
      subtext: "",
      text: "Đăng ký",
      url: "",
    }),
  },
};

export const EDITABLE_TYPES = Object.keys(BLOCK_SPECS);

/** Short name for a block in lists. */
export function blockLabel(block: Block) {
  return (
    block.title || block.text || BLOCK_SPECS[block.type]?.label || block.type
  );
}

/** Only http(s) and same-site paths may become links or images; anything else is dropped. */
export function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  // Browsers strip tabs/newlines inside URLs, so "/\t/x" would become "//x" (another site).
  if (/[\u0000-\u001F\u007F]/.test(url)) return undefined;
  // "//x" and "/\\x" are other sites in browsers, not same-site paths.
  if (/^\/(?![/\\])/.test(url)) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

/** One plain email address: no quotes, comments, spaces, "%" escapes, CR/LF or "?" (so no mailto headers such as bcc). */
export const EMAIL =
  /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/;

/**
 * `mailto:{address}` with exactly one EMAIL address, else undefined. Only for the email social link (the schema and
 * SocialList check the type); every other link goes through safeUrl, which rejects mailto:.
 */
export function safeMailto(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("mailto:"))
    return undefined;
  const address = value.slice(7);
  return address.length <= 254 && EMAIL.test(address) ? value : undefined;
}

/** YouTube/TikTok page URL → embed URL. Other hosts are never embedded. */
export function videoEmbed(value: unknown): string | undefined {
  const href = safeUrl(value);
  if (!href || href.startsWith("/")) return undefined;
  const url = new URL(href);
  const host = url.hostname.replace(/^(www\.|m\.)/, "");
  let id: string | undefined;
  if (host === "youtu.be") id = url.pathname.slice(1);
  else if (host === "youtube.com")
    id =
      url.pathname === "/watch"
        ? (url.searchParams.get("v") ?? undefined)
        : url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1];
  if (id && /^[\w-]{6,20}$/.test(id))
    return `https://www.youtube-nocookie.com/embed/${id}`;
  const tiktok =
    host === "tiktok.com" && url.pathname.match(/\/video\/(\d{8,25})/)?.[1];
  if (tiktok) return `https://www.tiktok.com/embed/v2/${tiktok}`;
  return undefined;
}
