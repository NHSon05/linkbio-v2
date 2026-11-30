import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => {},
    getAll: () => [],
  }),
}));
const getUser = vi.fn();
const signOut = vi.fn();
const isActiveAppUser = vi.fn();
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  createSessionClient: async () => ({ auth: { getUser, signOut } }),
  isActiveAppUser: () => isActiveAppUser(),
}));

import { GET } from "./route";

const location = (response: Response) => {
  const url = new URL(response.headers.get("location")!);
  return url.pathname + url.search;
};

// V2-24d: where the dashboard sends signed-in users who are not active Eosoft users.
describe("/auth/inactive", () => {
  beforeEach(() => {
    getUser.mockReset().mockResolvedValue({ data: { user: { id: "u" } } });
    signOut.mockReset().mockResolvedValue({ error: null });
    isActiveAppUser.mockReset();
  });

  it.each([
    ["inactive or not whitelisted", false],
    ["a failed check", null],
  ])("signs out on %s and shows the message", async (_, answer) => {
    isActiveAppUser.mockResolvedValue(answer);
    expect(location(await GET())).toBe("/login?error=inactive");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("never signs out an active user (a link to this route is harmless)", async () => {
    isActiveAppUser.mockResolvedValue(true);
    expect(location(await GET())).toBe("/");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("sends signed-out visitors to /login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(location(await GET())).toBe("/login");
    expect(isActiveAppUser).not.toHaveBeenCalled();
  });
});
