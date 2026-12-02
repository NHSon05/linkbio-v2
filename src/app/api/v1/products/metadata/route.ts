import { createSessionClient, isActiveAppUser } from "@/lib/auth";
import { lookupProductMetadata } from "@/lib/product-metadata";
import { publicHttpUrl } from "@/lib/product-metadata/public-page";
import { createRateLimiter } from "@/lib/rate-limit";

const allowLookup = createRateLimiter(20, 60_000);
const headers = { "Cache-Control": "private, no-store" };

function error(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers });
}

export async function POST(request: Request) {
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user)
    return error(401, "UNAUTHENTICATED", "Vui lòng đăng nhập lại.");
  const active = await isActiveAppUser(supabase);
  if (active === null)
    return error(503, "INTERNAL_ERROR", "Không kiểm tra được quyền truy cập.");
  if (!active)
    return error(403, "INACTIVE_USER", "Tài khoản chưa được cấp quyền.");
  if (!allowLookup(data.user.id))
    return error(429, "RATE_LIMITED", "Đợi một phút rồi thử lại.");

  const body =
    request.headers.get("content-type")?.split(";")[0] === "application/json"
      ? await request.json().catch(() => null)
      : null;
  const url = typeof body?.url === "string" ? publicHttpUrl(body.url) : null;
  if (!url)
    return error(
      400,
      "VALIDATION_ERROR",
      "Nhập liên kết sản phẩm HTTP hoặc HTTPS công khai.",
    );

  return Response.json(
    { data: await lookupProductMetadata(url, request.signal) },
    { headers },
  );
}
