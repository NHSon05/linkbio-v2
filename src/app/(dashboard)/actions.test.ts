import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({
  createSessionClient: async () => ({ rpc }),
  requireUser: vi.fn(),
}));
vi.mock("@/lib/pages", () => ({ atLeast: vi.fn(), getMembership: vi.fn() }));

import { saveDraft } from "./actions";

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
