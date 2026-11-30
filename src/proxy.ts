import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_LINK_HEADERS, getSupabaseEnv, GOOGLE_CALLBACK_PATH } from "@/lib/auth";
import { isStrayPublicPath, lookupPublicPage, publicPagePath } from "@/lib/publishing/exists";
import { EMAIL_CONFIRM_PATH, EMAIL_VERIFY_PATH } from "@/lib/emailConfirmation";
import { legacyDashboardUrl } from "@/lib/dashboard-url";

const authCallbacks = new Set([GOOGLE_CALLBACK_PATH, EMAIL_VERIFY_PATH]);

/** Refreshes the Supabase session cookie and sends signed-out visitors to /login. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Các callback tự xử lý xác thực và phiên đăng nhập.
  if (pathname === EMAIL_CONFIRM_PATH) return NextResponse.next({ headers: AUTH_LINK_HEADERS });
  if (authCallbacks.has(pathname)) return NextResponse.next();
  // The dashboard moved from /?tab=…&slug=… to /dashboard/{slug}/{view}; old links follow.
  // 307, not 308: browsers cache 308s, which would block ever using / for a landing page.
  if (pathname === "/")
    return NextResponse.redirect(new URL(legacyDashboardUrl(request.nextUrl.searchParams), request.url), 307);
  // Anonymous tracking beacons never use the session; skip the auth check for them.
  if (pathname === "/api/v1/events") return NextResponse.next();
  // Missing public pages must answer 404 here: the page itself streams, which fixes the status at 200.
  // Old addresses (/{username}/{slug}, renamed slugs) move permanently with a 308 that keeps the query.
  // Categories (/{slug}/{category}[/{sub}]) must exist in the live snapshot, else 404 (V2-31b).
  const publicPath = publicPagePath(pathname);
  const found = publicPath && (await lookupPublicPage(publicPath));
  if (publicPath ? !found : isStrayPublicPath(pathname))
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  if (found && found !== "page") return NextResponse.redirect(new URL(found.redirectTo + search, request.url), 308);

  const env = getSupabaseEnv();
  if (!env) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });

  // getClaims() validates the JWT and refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;

  // API routes answer 401 themselves instead of redirecting.
  if (pathname.startsWith("/api/")) return response;

  // Dashboard (/dashboard) cần đăng nhập; trang công khai /{slug} giữ nguyên.
  if (!signedIn && (pathname === "/dashboard" || pathname.startsWith("/dashboard/"))) {
    const target = new URL("/login", request.url);
    if (pathname !== "/dashboard") target.searchParams.set("next", pathname + search);
    return withCookies(NextResponse.redirect(target), response);
  }
  if (signedIn && pathname === "/login") {
    return withCookies(NextResponse.redirect(new URL("/dashboard", request.url)), response);
  }
  return response;
}

function withCookies(redirect: NextResponse, from: NextResponse) {
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  const cacheControl = from.headers.get("cache-control");
  if (cacheControl) redirect.headers.set("cache-control", cacheControl);
  return redirect;
}

export const config = {
  // Chrome DevTools tự dò workspace; không chuyển yêu cầu này sang đăng nhập.
  matcher: [
    "/((?!\\.well-known/appspecific/com\\.chrome\\.devtools\\.json$|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
