/**
 * V2-54: the element library. One entry per v2 element type: label, editable fields, starting props and schema.
 * `legacy` (kept v1 data) is deliberately absent, so it is never offered or edited.
 */
import type { z } from "zod";
import {
  ELEMENT_SCHEMAS,
  ELEMENT_TYPES,
  type ElementType,
} from "@/lib/schemas/page-v2";

/** A form field the element editor shows; `key` is the props key it edits. */
export type ElementField = {
  key: string;
  label: string;
  kind: "text" | "textarea" | "url" | "image" | "toggle" | "select";
  placeholder?: string;
  options?: { value: string; label: string }[];
};

type Props<T extends ElementType> = z.input<
  (typeof ELEMENT_SCHEMAS)[T]
>["props"];

export type ElementSpec<T extends ElementType = ElementType> = {
  label: string;
  /** One line for the "+ Thêm" picker. */
  summary: string;
  hint?: string;
  fields: ElementField[];
  /** Props of a newly added element (id, styles and visible are added by the editor). */
  create: () => NonNullable<Props<T>>;
  schema: (typeof ELEMENT_SCHEMAS)[T];
};

const url = (label: string, placeholder = "https://…"): ElementField => ({
  key: "url",
  label,
  kind: "url",
  placeholder,
});
const image = (label: string): ElementField => ({
  key: "thumbnail",
  label,
  kind: "image",
  placeholder: "https://…",
});
const featured: ElementField = {
  key: "featured",
  label: "Nổi bật (kiểu Bento)",
  kind: "toggle",
};

const SPECS: { [T in ElementType]: Omit<ElementSpec<T>, "schema"> } = {
  profile: {
    label: "Hồ sơ",
    summary: "Ảnh đại diện, tên và mô tả ngắn.",
    hint: "Ảnh đại diện, tên và giới thiệu của trang.",
    fields: [],
    create: () => ({}),
  },
  "social-links": {
    label: "Mạng xã hội",
    summary: "Hàng biểu tượng mạng xã hội.",
    hint: "Các liên kết mạng xã hội của trang.",
    fields: [],
    create: () => ({}),
  },
  text: {
    label: "Đoạn văn",
    summary: "Một đoạn chữ ngắn.",
    fields: [{ key: "text", label: "Nội dung", kind: "textarea" }],
    create: () => ({ text: "Đoạn văn mới" }),
  },
  image: {
    label: "Hình ảnh",
    summary: "Ảnh, có thể kèm liên kết.",
    fields: [
      { key: "src", label: "Ảnh", kind: "image", placeholder: "https://…" },
      { key: "alt", label: "Mô tả ảnh (cho trình đọc màn hình)", kind: "text" },
      url("Liên kết khi bấm"),
    ],
    create: () => ({ src: "", alt: "" }),
  },
  button: {
    label: "Nút liên kết",
    summary: "Nút bấm dẫn tới một trang web.",
    fields: [
      {
        key: "text",
        label: "Chữ trên nút",
        kind: "text",
        placeholder: "Tự dùng tên miền nếu để trống",
      },
      { key: "subtext", label: "Dòng phụ (kiểu Bento)", kind: "textarea" },
      url("Liên kết"),
      featured,
    ],
    create: () => ({ url: "" }),
  },
  video: {
    label: "Video",
    summary: "Nhúng video YouTube hoặc TikTok.",
    hint: "Dán link YouTube hoặc TikTok.",
    fields: [
      { key: "title", label: "Tiêu đề", kind: "text" },
      url("Link video", "https://youtube.com/watch?v=…"),
    ],
    create: () => ({ title: "Video mới", url: "" }),
  },
  banner: {
    label: "Banner",
    summary: "Tiêu đề lớn trên ảnh nền.",
    fields: [
      { key: "text", label: "Tiêu đề lớn", kind: "text" },
      { key: "subtext", label: "Dòng phụ", kind: "text" },
      image("Ảnh nền"),
      url("Liên kết khi bấm"),
      featured,
    ],
    create: () => ({ text: "Ưu đãi hôm nay", subtext: "" }),
  },
  carousel: {
    label: "Băng chuyền",
    summary: "Dải sản phẩm nổi bật trượt ngang.",
    fields: [{ key: "title", label: "Tiêu đề", kind: "text" }],
    create: () => ({ title: "Nổi bật", items: [] }),
  },
  "product-grid": {
    label: "Lưới sản phẩm",
    summary: "Lưới các sản phẩm affiliate.",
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
  catalog: {
    label: "Danh mục",
    summary: "Liên kết tới các danh mục sản phẩm.",
    hint: "Đổi ảnh bìa của từng danh mục trong tab Cửa hàng.",
    fields: [
      {
        key: "layout",
        label: "Kiểu hiển thị danh mục",
        kind: "select",
        placeholder: "Nút danh mục",
        options: [
          { value: "chips", label: "Nút danh mục" },
          { value: "carousel", label: "Carousel ảnh bìa" },
        ],
      },
    ],
    create: () => ({}),
  },
  divider: {
    label: "Đường kẻ",
    summary: "Đường phân cách giữa các phần.",
    fields: [],
    create: () => ({}),
  },
  spacer: {
    label: "Khoảng trống",
    summary: "Khoảng cách giữa các phần.",
    fields: [
      {
        key: "size",
        label: "Độ cao",
        kind: "select",
        options: [
          { value: "sm", label: "Nhỏ" },
          { value: "md", label: "Vừa" },
          { value: "lg", label: "Lớn" },
        ],
      },
    ],
    create: () => ({ size: "md" }),
  },
  card: {
    label: "Thẻ nội dung",
    summary: "Thẻ có ảnh, tiêu đề và mô tả.",
    fields: [
      { key: "text", label: "Tiêu đề", kind: "text" },
      { key: "subtext", label: "Mô tả", kind: "textarea" },
      image("Ảnh"),
      url("Liên kết khi bấm"),
      featured,
    ],
    create: () => ({ text: "Thẻ mới", subtext: "" }),
  },
  subscribe: {
    label: "Đăng ký nhận tin",
    summary: "Nút mở biểu mẫu đăng ký của bạn.",
    hint: "Nút mở biểu mẫu của bạn (Google Form, Mailchimp…) ở tab mới. Linktree không lưu email nào.",
    fields: [
      { key: "title", label: "Tiêu đề", kind: "text" },
      { key: "subtext", label: "Mô tả", kind: "textarea" },
      { key: "text", label: "Chữ trên nút", kind: "text" },
      url("Link biểu mẫu đăng ký"),
    ],
    create: () => ({
      title: "Nhận tin mới",
      subtext: "",
      text: "Đăng ký",
      url: "",
    }),
  },
};

export const ELEMENTS = Object.fromEntries(
  ELEMENT_TYPES.map((t) => [t, { ...SPECS[t], schema: ELEMENT_SCHEMAS[t] }]),
) as { [T in ElementType]: ElementSpec<T> };
