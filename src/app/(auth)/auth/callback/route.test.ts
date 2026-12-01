import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: () => {},
    getAll: () => [],
  }),
}));
const exchangeCodeForSession = vi.fn();
const signOut = vi.fn();
const isActiveAppUser = vi.fn();
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  createSessionClient: async () => ({
    auth: { exchangeCodeForSession, signOut },
  }),
  isActiveAppUser: () => isActiveAppUser(),
}));

import { NextRequest } from "next/server";
import { GOOGLE_ATTEMPT_COOKIE } from "@/lib/auth";
import { GET } from "./route";

const callback = (query: string) => GET(new NextRequest("http://localhost:3000/auth/callback?" + query));
const location = (response: Response) => {
  const url = new URL(response.headers.get("location")!);
  return url.pathname + url.search;
};

// V2-24d: the sign-in gate after Google's callback.
describe("Google callback gate", () => {
  beforeEach(() => {
    jar.clear();
    jar.set(GOOGLE_ATTEMPT_COOKIE, JSON.stringify({ flowId: "flow", next: "/?page=x" }));
    exchangeCodeForSession.mockReset().mockResolvedValue({
      data: { session: {} },
      error: null,
    });
    signOut.mockReset().mockResolvedValue({ error: null });
    isActiveAppUser.mockReset();
  });

  it("keeps the session of an active, whitelisted user", async () => {
    isActiveAppUser.mockResolvedValue(true);
    expect(location(await callback("code=abc"))).toBe("/?page=x");
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    ["inactive or not whitelisted", false],
    ["a failed check", null],
  ])("signs out on %s", async (_, answer) => {
    isActiveAppUser.mockResolvedValue(answer);
    const target = location(await callback("code=abc"));
    expect(target).toMatch(/^\/login\?error=inactive/);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("shows GoTrue's banned error (Eosoft's trigger bans unlisted signups) as not allowed", async () => {
    const target = location(await callback("error=access_denied&error_code=user_banned"));
    expect(target).toMatch(/^\/login\?error=inactive/);
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("answers the Google error for a failed exchange, without the gate", async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: { message: "bad code" },
    });
    expect(location(await callback("code=abc"))).toMatch(/^\/login\?error=google/);
    expect(isActiveAppUser).not.toHaveBeenCalled();
  });
});
