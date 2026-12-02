import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isDashboardPath, parseWorkspacePath } from "@/lib/dashboard-url";
import { DB_SCHEMA, getSupabaseEnv, GOOGLE_CALLBACK_PATH } from "@/lib/auth";
import { isStrayPublicPath, lookupPublicPage, publicPagePath } from "@/lib/publishing/exists";

/** Refreshes the Supabase session cookie and sends signed-out visitors to /login. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Callback Google tự xử lý xác thực và phiên đăng nhập.
  if (pathname === GOOGLE_CALLBACK_PATH) return NextResponse.next();
  // Missing public pages must answer 404 here: the page itself streams, which fixes the status at 200.
  // Old addresses (renamed slugs, /{old}[/{category}…]) move permanently with a 308 that keeps the query.
  // Hidden pages (social page not active) answer 404 here even while their render is cached (V2-24d).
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
  const { data: session } = await supabase.auth.getClaims();
  const signedIn = !!session?.claims;

  // API routes answer 401 themselves instead of redirecting.
  if (pathname.startsWith("/api/")) return response;

  // Dashboard (/) cần đăng nhập; trang công khai /{slug} giữ nguyên.
  if (!signedIn && (pathname === "/" || isDashboardPath(pathname))) {
    const target = new URL("/login", request.url);
    if (pathname !== "/" || search) target.searchParams.set("next", pathname + search);
    return withCookies(NextResponse.redirect(target), response);
  }
  // The editor streams. Resolve missing or inaccessible pages before it can send HTTP 200.
  const editorRoute = signedIn ? parseWorkspacePath(pathname) : null;
  if (editorRoute) {
    const { data, error } = await supabase
      .schema(DB_SCHEMA)
      .from("pages")
      .select("id")
      .eq("slug", editorRoute.slug)
      .maybeSingle();
    if (!error && !data) {
      return withCookies(
        NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 }),
        response,
      );
    }
  }
  if (signedIn && pathname === "/login") {
    return withCookies(NextResponse.redirect(new URL("/", request.url)), response);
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
