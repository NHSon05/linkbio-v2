/**
 * Starter pages for the template picker's live previews: copies of the v2 `default_config` each template gets in
 * supabase/migrations/20261130090000_builder_v2.sql, so the picture is exactly the page you start with.
 * template-samples.test.ts fails if a later migration changes a starter without updating this file.
 */
export const TEMPLATE_SAMPLES: Record<string, object> = {
  classic: {
    schemaVersion: 2,
    presetId: "classic",
    styleId: "light",
    style: {},
    desktop: {
      mode: "center",
      columns: 2,
    },
    profile: {
      title: "Tên của bạn",
      subtitle: "Giới thiệu ngắn về bạn",
      socials: [],
    },
    elements: [
      {
        id: "el-profile",
        type: "profile",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "el-socials",
        type: "social-links",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "b-hero",
        type: "banner",
        props: {
          text: "Chào mừng bạn ghé trang của mình",
          subtext: "Sửa dòng này trong Nội dung trang",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
      {
        id: "b-link-1",
        type: "button",
        props: {
          text: "Website của mình",
          url: "https://example.com",
        },
        styles: {
          layout: "list",
        },
        visible: true,
      },
      {
        id: "b-link-2",
        type: "button",
        props: {
          text: "Liên hệ hợp tác",
          url: "https://example.com/contact",
        },
        styles: {
          layout: "list",
        },
        visible: true,
      },
      {
        id: "b-card-1",
        type: "card",
        props: {
          text: "Bài viết nổi bật",
          subtext: "Thay bằng nội dung bạn muốn giới thiệu",
        },
        styles: {
          layout: "list",
        },
        visible: true,
      },
      {
        id: "b-foot",
        type: "button",
        props: {
          text: "Theo dõi mình",
          url: "https://example.com",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
    ],
  },
  "video-first": {
    schemaVersion: 2,
    presetId: "video-led",
    styleId: "dark",
    style: {},
    desktop: {
      mode: "split",
      columns: 2,
    },
    profile: {
      title: "Tên kênh",
      subtitle: "Video mới mỗi tuần",
      socials: [],
    },
    elements: [
      {
        id: "el-profile",
        type: "profile",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "el-socials",
        type: "social-links",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "b-video",
        type: "video",
        props: {
          title: "Video mới nhất",
          url: "",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
      {
        id: "b-card-1",
        type: "card",
        props: {
          text: "Series nổi bật",
          subtext: "Mô tả ngắn",
        },
        styles: {
          layout: "slide",
        },
        visible: true,
      },
      {
        id: "b-card-2",
        type: "card",
        props: {
          text: "Hậu trường",
          subtext: "Mô tả ngắn",
        },
        styles: {
          layout: "slide",
        },
        visible: true,
      },
      {
        id: "b-link-1",
        type: "button",
        props: {
          text: "Kênh YouTube",
          url: "https://youtube.com",
        },
        styles: {
          layout: "slide",
        },
        visible: true,
      },
      {
        id: "b-foot",
        type: "button",
        props: {
          text: "Liên hệ hợp tác",
          url: "https://example.com/contact",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
    ],
  },
  "shop-grid": {
    schemaVersion: 2,
    presetId: "shop-grid",
    styleId: "light",
    style: {
      accent: "#E6CA9A",
      radius: 20,
      button: "rounded",
      look: "default",
    },
    desktop: {
      mode: "grid",
      columns: 3,
    },
    profile: {
      title: "Tên shop",
      subtitle: "Sản phẩm mình chọn lọc",
      socials: [],
    },
    elements: [
      {
        id: "el-profile",
        type: "profile",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "el-socials",
        type: "social-links",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "b-hero",
        type: "banner",
        props: {
          text: "Ưu đãi tuần này",
          subtext: "Nhập mã của bạn ở đây",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
      {
        id: "b-shop",
        type: "product-grid",
        props: {
          title: "Đồ mình hay dùng",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-card-1",
        type: "card",
        props: {
          text: "Review mới",
          subtext: "Mô tả ngắn",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-link-1",
        type: "button",
        props: {
          text: "Shop chính thức",
          url: "https://example.com",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-foot",
        type: "button",
        props: {
          text: "Chat với mình",
          url: "https://example.com",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
    ],
  },
  bento: {
    schemaVersion: 2,
    presetId: "bento",
    styleId: "bento",
    style: {},
    desktop: {
      mode: "center",
      columns: 2,
    },
    profile: {
      title: "Tên thương hiệu",
      subtitle: "Ý tưởng mới mỗi ngày. Tiếp thêm cảm hứng sáng tạo.",
      socials: [
        {
          type: "instagram",
          url: "https://instagram.com",
        },
        {
          type: "youtube",
          url: "https://youtube.com",
        },
        {
          type: "tiktok",
          url: "https://tiktok.com",
        },
      ],
    },
    elements: [
      {
        id: "el-profile",
        type: "profile",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "el-socials",
        type: "social-links",
        props: {},
        styles: {},
        visible: true,
      },
      {
        id: "b-hero",
        type: "card",
        props: {
          text: "Ý tưởng mới nhất",
          subtext: "Cập nhật mỗi ngày",
          url: "https://example.com",
          featured: true,
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
      {
        id: "b-card-1",
        type: "card",
        props: {
          text: "Kênh YouTube",
          subtext: "Xem và đăng ký",
          url: "https://youtube.com",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-card-2",
        type: "card",
        props: {
          text: "Blog & góc nhìn",
          subtext: "Mẹo, xu hướng và hơn thế",
          url: "https://example.com/blog",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-card-3",
        type: "card",
        props: {
          text: "Công cụ yêu thích",
          subtext: "Đồ mình dùng mỗi ngày",
          url: "https://example.com/tools",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-card-4",
        type: "card",
        props: {
          text: "Ưu đãi & mã giảm giá",
          subtext: "Chỉ có ở đây",
          url: "https://example.com/deals",
        },
        styles: {
          layout: "grid",
        },
        visible: true,
      },
      {
        id: "b-sub",
        type: "subscribe",
        props: {
          title: "Nhận bản tin",
          subtext: "Cập nhật mới nhất mỗi tuần",
          text: "Đăng ký",
          url: "https://example.com/newsletter",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
      {
        id: "b-banner",
        type: "banner",
        props: {
          text: "35+ mẫu hook quảng cáo",
          subtext: "Tài liệu miễn phí, tải về ngay",
          url: "https://example.com/free",
        },
        styles: {
          layout: "stack",
        },
        visible: true,
      },
    ],
  },
};
