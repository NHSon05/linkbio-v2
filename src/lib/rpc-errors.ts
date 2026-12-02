/**
 * V2-24c: the error codes of the linktree_* RPCs (EOS-SOFT baseline, V2-26a). The database raises them as
 * `RAISE EXCEPTION '<CODE>' USING ERRCODE = 'PT<status>'`, so supabase-js reports the code as `error.message`
 * and the HTTP status as `status`. Never show the raw database message to users.
 */
export type RpcErrorKind =
  | "unauthenticated"
  | "inactive"
  | "page_not_found"
  | "social_page_not_found"
  | "template_not_found"
  | "linktree_exists"
  | "slug_taken"
  | "invalid_slug"
  | "invalid_config"
  | "revision_conflict"
  | "forbidden"
  | "unknown";

const BY_CODE: Record<string, RpcErrorKind> = {
  UNAUTHENTICATED: "unauthenticated",
  INACTIVE_USER: "inactive",
  PAGE_NOT_FOUND: "page_not_found",
  SOCIAL_PAGE_NOT_FOUND: "social_page_not_found",
  TEMPLATE_NOT_FOUND: "template_not_found",
  LINKTREE_EXISTS: "linktree_exists",
  SLUG_TAKEN: "slug_taken",
  INVALID_SLUG: "invalid_slug",
  INVALID_CONFIG: "invalid_config",
  REVISION_CONFLICT: "revision_conflict",
};

/** The kind of a failed RPC call: the code in the message first, then the HTTP status. */
export function rpcErrorKind(
  error: { message?: string | null } | null | undefined,
  status?: number,
): RpcErrorKind {
  const byCode = BY_CODE[error?.message ?? ""];
  if (byCode) return byCode;
  if (status === 401) return "unauthenticated";
  // A missing grant (42501) also answers 401/403; it is not the INACTIVE_USER code, so the session stays.
  if (status === 403) return "forbidden";
  if (status === 404) return "page_not_found";
  return "unknown";
}

/** Vietnamese messages shown in the dashboard. */
export const RPC_MESSAGES: Record<RpcErrorKind, string> = {
  unauthenticated: "Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.",
  inactive: "Tài khoản chưa được cấp quyền.",
  page_not_found:
    "Không tìm thấy trang, hoặc bạn không còn quyền với trang này.",
  social_page_not_found:
    "Không tìm thấy trang mạng xã hội này, hoặc bạn không còn được giao trang.",
  template_not_found: "Chọn một mẫu thiết kế.",
  linktree_exists: "Trang mạng xã hội này đã có Linktree.",
  slug_taken: "Slug này đã được dùng.",
  invalid_slug:
    "Slug dài 3–30 ký tự, gồm chữ thường, số hoặc dấu gạch ngang, và không trùng tên hệ thống.",
  invalid_config:
    "Máy chủ từ chối bản nháp (INVALID_CONFIG): sai mẫu/preset của trang hoặc quá 512 KB.",
  revision_conflict:
    "Trang đã được lưu ở nơi khác. Tải lại trang để lấy bản mới nhất.",
  forbidden: "Bạn không có quyền làm việc này.",
  unknown: "Đã có lỗi xảy ra. Vui lòng thử lại.",
};
