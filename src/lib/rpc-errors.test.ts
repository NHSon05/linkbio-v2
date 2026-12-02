import { describe, expect, it } from "vitest";
import { rpcErrorKind } from "./rpc-errors";

describe("rpcErrorKind (V2-24c)", () => {
  it.each([
    ["UNAUTHENTICATED", 401, "unauthenticated"],
    ["INACTIVE_USER", 403, "inactive"],
    ["PAGE_NOT_FOUND", 404, "page_not_found"],
    ["SOCIAL_PAGE_NOT_FOUND", 404, "social_page_not_found"],
    ["TEMPLATE_NOT_FOUND", 404, "template_not_found"],
    ["LINKTREE_EXISTS", 409, "linktree_exists"],
    ["SLUG_TAKEN", 409, "slug_taken"],
    ["INVALID_SLUG", 400, "invalid_slug"],
    ["INVALID_CONFIG", 400, "invalid_config"],
    ["REVISION_CONFLICT", 409, "revision_conflict"],
  ])("maps %s (%i) to %s", (message, status, kind) => {
    expect(rpcErrorKind({ message }, status)).toBe(kind);
  });

  it("falls back to the HTTP status for other messages", () => {
    expect(rpcErrorKind({ message: "JWT expired" }, 401)).toBe(
      "unauthenticated",
    );
    // A missing grant is not the inactive-user code: it must not sign the user out.
    expect(rpcErrorKind({ message: "permission denied" }, 403)).toBe(
      "forbidden",
    );
    expect(rpcErrorKind({ message: "x" }, 404)).toBe("page_not_found");
    expect(rpcErrorKind({ message: "boom" }, 500)).toBe("unknown");
    expect(rpcErrorKind(null)).toBe("unknown");
  });
});
