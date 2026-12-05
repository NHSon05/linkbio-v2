import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const updateTag = vi.fn();
vi.mock("next/cache", () => ({
  updateTag: (...args: unknown[]) => updateTag(...args),
}));
// redirect() throws in Next; the mock throws too, so code after it never runs.
const redirect = vi.fn((to: string) => {
  throw new Error("REDIRECT " + to);
});
vi.mock("next/navigation", () => ({
  redirect: (to: string) => redirect(to),
}));
const rpc = vi.fn();
const upload = vi.fn();
const remove = vi.fn();
const insert = vi.fn();
const signOutLocal = vi.fn();
vi.mock("@/lib/auth", () => ({
  createSessionClient: async () => ({
    rpc,
    from: () => ({ insert }),
    storage: {
      from: () => ({
        upload,
        remove,
        getPublicUrl: (path: string) => ({
          data: { publicUrl: "https://cdn.test/" + path },
        }),
      }),
    },
  }),
  requireUser: async () => ({ id: "user-1" }),
  signOutLocal: () => signOutLocal(),
  INACTIVE_LOGIN: "/login?error=inactive",
}));
vi.mock("@/lib/publishing/published", () => ({
  pageTag: (id: string) => "page:" + id,
  pathTag: (path: string) => "path:" + path,
}));
const readDraft = vi.fn();
vi.mock("@/lib/pages", () => ({
  UUID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  readDraft: (...args: unknown[]) => readDraft(...args),
}));

import {
  checkSlug,
  createPage,
  publishPage,
  saveDraft,
  uploadImage,
} from "./actions";

const PAGE = "00000000-0000-4000-8000-000000000001";
const config = (elements: unknown[]) => ({
  schemaVersion: 2,
  presetId: "classic",
  styleId: "light",
  profile: { title: "Shop" },
  elements,
});
const button = (id: string, url: string) => ({
  id,
  type: "button",
  props: { text: "Mua", url },
});

describe("saveDraft validation (V2-57)", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({
      data: [{ revision: 3 }],
      error: null,
      status: 200,
    });
  });

  it("sends a valid v2 config to linktree_save_draft, parsed with defaults", async () => {
    const result = await saveDraft(
      PAGE,
      2,
      config([button("el-1", "https://x.vn")]),
    );
    expect(result).toEqual({ revision: 3 });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("linktree_save_draft");
    expect(args.p_config.elements[0]).toMatchObject({
      visible: true,
      styles: {},
    });
    expect(args.p_config.schemaVersion).toBe(2);
  });

  it.each([
    [
      "a javascript: URL",
      config([button("el-1", "javascript:alert(1)")]),
      /http\(s\)/,
    ],
    [
      "an unknown element type",
      config([{ id: "x", type: "iframe", props: {} }]),
      /không hợp lệ/,
    ],
    [
      "an unknown prop",
      config([{ id: "x", type: "text", props: { html: "<script>" } }]),
      /không hợp lệ/,
    ],
    [
      "101 elements",
      config(
        Array.from({ length: 101 }, (_, i) => ({
          id: "d" + i,
          type: "divider",
        })),
      ),
      /101 phần tử, tối đa 100/,
    ],
    [
      "a v1 config",
      { schemaVersion: 1, template: "classic", profile: { title: "x" } },
      /không hợp lệ/,
    ],
  ])("rejects %s before calling the database", async (_, draft, message) => {
    const result = await saveDraft(PAGE, 2, draft);
    expect(result).toEqual({ error: expect.stringMatching(message) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a malformed page id or revision", async () => {
    expect(await saveDraft("../x", 2, config([]))).toHaveProperty("error");
    expect(await saveDraft(PAGE, 1.5, config([]))).toHaveProperty("error");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("saveDraft revision conflict", () => {
  beforeEach(() => {
    rpc.mockReset();
    readDraft.mockReset();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "REVISION_CONFLICT" },
      status: 409,
    });
  });

  it("returns the newer draft's revision so the editor can save over it", async () => {
    readDraft.mockResolvedValue({ revision: 7, config: config([]) });
    expect(await saveDraft(PAGE, 2, config([]))).toEqual({
      conflict: true,
      error: expect.stringMatching(/đã được lưu ở nơi khác/),
      latestRevision: 7,
    });
    expect(readDraft).toHaveBeenCalledWith(PAGE);
  });

  it("is still a conflict, without a revision, when the newer draft can't be read", async () => {
    readDraft.mockRejectedValue(new Error("db down"));
    const result = await saveDraft(PAGE, 2, config([]));
    expect(result).toMatchObject({ conflict: true });
    expect(result).not.toHaveProperty("latestRevision", expect.anything());
    readDraft.mockResolvedValue(null);
    expect(await saveDraft(PAGE, 2, config([]))).toMatchObject({
      conflict: true,
      latestRevision: undefined,
    });
  });
});

// Review M3: linktree_publish_page() doesn't validate, so a draft saved past the app's checks must not go live.
describe("publishPage validation", () => {
  beforeEach(() => {
    rpc.mockReset();
    updateTag.mockReset();
    readDraft.mockReset();
    rpc.mockReturnValue({
      single: async () => ({
        data: { revision: 4, slug: "shop" },
        error: null,
        status: 200,
      }),
    });
  });

  it("refuses a draft that doesn't parse, before calling linktree_publish_page", async () => {
    readDraft.mockResolvedValue({
      revision: 4,
      config: {
        schemaVersion: 2,
        presetId: "classic",
        styleId: "light",
        profile: { title: 1 },
      },
    });
    expect(await publishPage(PAGE, 4)).toEqual({
      error: expect.stringMatching(/không hợp lệ nên chưa thể xuất bản/),
    });
    expect(readDraft).toHaveBeenCalledWith(PAGE);
    expect(rpc).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("refuses when the draft moved past the expected revision", async () => {
    readDraft.mockResolvedValue({ revision: 5, config: config([]) });
    expect(await publishPage(PAGE, 4)).toMatchObject({ conflict: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers not found when the draft isn't visible, and a generic error when reading fails", async () => {
    readDraft.mockResolvedValue(null);
    expect(await publishPage(PAGE, 4)).toEqual({
      error: expect.stringMatching(/^Không tìm thấy trang/),
    });
    readDraft.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await publishPage(PAGE, 4)).toEqual({
      error: "Không xuất bản được. Vui lòng thử lại.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("saves and publishes the extended editor config for the same Linktree ID", async () => {
    const draft = {
      ...config([
        { id: "hero", type: "profile", props: { headerLayout: "hero" } },
        {
          id: "collection",
          type: "collection",
          props: { title: "Đề xuất", layout: "grid" },
          children: [button("product", "https://x.vn")],
        },
      ]),
      style: { buttonStyle: "outline", titleFont: "Manrope" },
    };
    rpc.mockResolvedValueOnce({
      data: [{ revision: 4 }],
      error: null,
      status: 200,
    });

    expect(await saveDraft(PAGE, 3, draft)).toEqual({ revision: 4 });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("linktree_save_draft");
    expect(args).toMatchObject({
      p_page_id: PAGE,
      p_expected_revision: 3,
      p_config: draft,
    });

    readDraft.mockResolvedValue({ revision: 4, config: args.p_config });
    expect(await publishPage(PAGE, 4)).toEqual({ revision: 4 });
    expect(rpc).toHaveBeenLastCalledWith("linktree_publish_page", {
      p_page_id: PAGE,
      p_expected_revision: 4,
    });
    expect(updateTag).toHaveBeenCalledWith("page:" + PAGE);
    expect(updateTag).toHaveBeenCalledWith("path:/shop");
  });

  it("publishes a valid v2 or v1 draft and refreshes the cache", async () => {
    for (const draft of [
      config([button("el-1", "https://x.vn")]),
      { template: "bento", profile: { title: "Old page" } },
    ]) {
      readDraft.mockResolvedValue({ revision: 4, config: draft });
      expect(await publishPage(PAGE, 4)).toEqual({ revision: 4 });
    }
    expect(rpc).toHaveBeenCalledWith("linktree_publish_page", {
      p_page_id: PAGE,
      p_expected_revision: 4,
    });
    expect(updateTag).toHaveBeenCalled();
  });
});

const failed = (message: string, status: number) => ({
  data: null,
  error: { message, code: "PT" + status },
  status,
});
const SOCIAL = "00000000-0000-4000-8000-0000000000aa";
const createForm = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    socialPageId: SOCIAL,
    template: "classic",
    slug: "my-shop",
    ...fields,
  }))
    form.set(k, v);
  return form;
};

// V2-24c/d: the linktree_* error codes and what the user sees.
describe("RPC error mapping", () => {
  beforeEach(() => {
    rpc.mockReset();
    redirect.mockClear();
    signOutLocal.mockReset();
    updateTag.mockReset();
  });

  it("signs out and shows the not-allowed message on INACTIVE_USER", async () => {
    rpc.mockResolvedValue(failed("INACTIVE_USER", 403));
    await expect(saveDraft(PAGE, 2, config([]))).rejects.toThrow(
      "REDIRECT /login?error=inactive",
    );
    expect(signOutLocal).toHaveBeenCalledTimes(1);
  });

  it("sends an expired session to /login without signing out", async () => {
    rpc.mockResolvedValue(failed("UNAUTHENTICATED", 401));
    await expect(checkSlug("my-shop")).rejects.toThrow("REDIRECT /login");
    expect(signOutLocal).not.toHaveBeenCalled();
  });

  it("does not sign out on a 403 that is not INACTIVE_USER", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue(failed("permission denied for function", 403));
    expect(await saveDraft(PAGE, 2, config([]))).toEqual({
      error: "Bạn không có quyền làm việc này.",
    });
    expect(signOutLocal).not.toHaveBeenCalled();
  });

  it.each([
    ["REVISION_CONFLICT", 409, { conflict: true }],
    [
      "PAGE_NOT_FOUND",
      404,
      { error: expect.stringMatching(/^Không tìm thấy trang/) },
    ],
    ["INVALID_CONFIG", 400, { error: expect.stringMatching(/INVALID_CONFIG/) }],
  ])("save draft: %s", async (code, status, expected) => {
    rpc.mockResolvedValue(failed(code, status));
    expect(await saveDraft(PAGE, 2, config([]))).toMatchObject(expected);
  });

  it("creates the Linktree of a social page and opens its editor", async () => {
    rpc.mockResolvedValue({ data: { id: PAGE }, error: null, status: 200 });
    await expect(createPage({}, createForm({}))).rejects.toThrow(
      "REDIRECT /dashboard/my-shop/content",
    );
    expect(rpc).toHaveBeenCalledWith("linktree_create_page", {
      p_social_page_id: SOCIAL,
      p_template_key: "classic",
      p_slug: "my-shop",
    });
    expect(updateTag).toHaveBeenCalledWith("path:/my-shop");
  });

  it.each([
    ["SLUG_TAKEN", 409, /đã được dùng/],
    ["INVALID_SLUG", 400, /3–30 ký tự/],
    ["SOCIAL_PAGE_NOT_FOUND", 404, /trang mạng xã hội/],
    ["TEMPLATE_NOT_FOUND", 404, /mẫu thiết kế/],
  ])("create page: %s", async (code, status, message) => {
    rpc.mockResolvedValue(failed(code, status));
    const state = await createPage({}, createForm({}));
    expect(state.error).toMatch(message);
    if (code === "SLUG_TAKEN") expect(state.suggestion).toMatch(/^my-shop-/);
  });

  it("opens the existing Linktree on LINKTREE_EXISTS", async () => {
    rpc.mockResolvedValue(failed("LINKTREE_EXISTS", 409));
    await expect(createPage({}, createForm({}))).rejects.toThrow(
      `REDIRECT /?social=${SOCIAL}`,
    );
  });

  it("rejects a malformed social page id or template before calling the database", async () => {
    expect(
      (await createPage({}, createForm({ socialPageId: "x" }))).error,
    ).toMatch(/trang mạng xã hội/);
    expect(
      (await createPage({}, createForm({ template: "../x" }))).error,
    ).toMatch(/mẫu thiết kế/);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("uploadImage (V2-24c)", () => {
  const png = () =>
    new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])],
      "../../evil.png",
      { type: "image/png" },
    );
  beforeEach(() => {
    upload.mockReset().mockResolvedValue({ error: null });
    insert.mockReset().mockResolvedValue({ error: null });
    remove.mockReset();
  });

  it("stores the file under <page_id>/ with a server-chosen name and records it for the page", async () => {
    const form = new FormData();
    form.set("pageId", PAGE);
    form.set("file", png());
    const result = await uploadImage(form);
    const [path] = upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${PAGE}/[0-9a-f-]{36}\\.png$`));
    expect(insert).toHaveBeenCalledWith({
      page_id: PAGE,
      owner_id: "user-1",
      storage_path: path,
      mime_type: "image/png",
      bytes: 9,
    });
    expect(result).toEqual({ url: "https://cdn.test/" + path });
  });

  it("rejects a missing or malformed page id", async () => {
    const form = new FormData();
    form.set("pageId", "../other");
    form.set("file", png());
    expect(await uploadImage(form)).toHaveProperty("error");
    expect(upload).not.toHaveBeenCalled();
  });
});
