import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const updateTag = vi.fn();
vi.mock("next/cache", () => ({
  updateTag: (...args: unknown[]) => updateTag(...args),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({
  createSessionClient: async () => ({ rpc }),
  requireUser: vi.fn(),
}));
const readDraft = vi.fn();
vi.mock("@/lib/pages", () => ({
  atLeast: vi.fn(),
  getMembership: vi.fn(),
  readDraft: (...args: unknown[]) => readDraft(...args),
}));

import { publishPage, saveDraft } from "./actions";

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

  it("sends a valid v2 config to save_draft, parsed with defaults", async () => {
    const result = await saveDraft(
      PAGE,
      2,
      config([button("el-1", "https://x.vn")]),
    );
    expect(result).toEqual({ revision: 3 });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("save_draft");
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

// Review M3: publish_page() doesn't validate, so a draft saved past the app's checks must not go live.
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

  it("refuses a draft that doesn't parse, before calling publish_page", async () => {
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
      error: "Không tìm thấy trang.",
    });
    readDraft.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await publishPage(PAGE, 4)).toEqual({
      error: "Không xuất bản được. Vui lòng thử lại.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("publishes a valid v2 or v1 draft and refreshes the cache", async () => {
    for (const draft of [
      config([button("el-1", "https://x.vn")]),
      { template: "bento", profile: { title: "Old page" } },
    ]) {
      readDraft.mockResolvedValue({ revision: 4, config: draft });
      expect(await publishPage(PAGE, 4)).toEqual({ revision: 4 });
    }
    expect(rpc).toHaveBeenCalledWith("publish_page", {
      p_page_id: PAGE,
      p_expected_revision: 4,
    });
    expect(updateTag).toHaveBeenCalled();
  });
});
