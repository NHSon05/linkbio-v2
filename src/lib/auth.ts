import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection, NextResponse } from "next/server";

/** V2-10b: our tables and functions live in schema `linktree`, apart from Eosoft's `public` (data-model.md). */
export const DB_SCHEMA = "linktree";

export function getSupabaseEnv() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function supabaseEnv() {
  const env = getSupabaseEnv();
  if (!env) throw new Error("Missing Supabase URL or publishable key");
  return env;
}

/** Supabase client bound to the session cookies of the current request. */
export async function createSessionClient() {
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    db: { schema: DB_SCHEMA },
    cookies: {
      getAll: () => store.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet)
            store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** Returns the signed-in user, or redirects to /login. */
export async function requireUser() {
  // Supabase reads the clock while loading the session, so render at request time.
  await connection();
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return data.user;
}

type SessionClient = Awaited<ReturnType<typeof createSessionClient>>;

/**
 * V2-24d: Eosoft's sign-in gate, `public.is_active_app_user()` (users.status = 'active' and an active
 * allowed_emails row), asked with the caller's own session. true/false is the answer; null means the check
 * itself failed (network, missing grant), which callers must treat as "not allowed", never as active.
 */
export async function isActiveAppUser(
  supabase: SessionClient,
): Promise<boolean | null> {
  const { data, error } = await supabase
    .schema("public")
    .rpc("is_active_app_user");
  if (error) {
    console.error("is_active_app_user failed", error.code || "unknown");
    return null;
  }
  return data === true;
}

/** Where a signed-in user who is not (or no longer) whitelisted is sent: it signs out, then shows /login. */
export const INACTIVE_PATH = "/auth/inactive";
export const INACTIVE_LOGIN = "/login?error=inactive";

/**
 * V2-24d: the dashboard's gate, checked on every request. Returns the signed-in, active user. Signed-out users
 * go to /login; inactive or unlisted ones to INACTIVE_PATH, which signs out (a Server Component cannot clear
 * cookies itself). A failed check throws instead, so an outage neither signs anyone out nor lets them in.
 */
export async function requireActiveUser() {
  await connection();
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  const active = await isActiveAppUser(supabase);
  if (active === false) redirect(INACTIVE_PATH);
  if (active === null) throw new Error("Không kiểm tra được quyền truy cập.");
  return data.user;
}

export type DashboardAccount = {
  email: string;
  name: string;
  avatarUrl: string | null;
};

export function dashboardAccount(user: User): DashboardAccount {
  const { avatar_url, picture, full_name, name } = user.user_metadata;
  const nonEmpty = (value: unknown): value is string =>
    typeof value === "string" && !!value.trim();
  const email = user.email ?? "";
  return {
    email,
    name: [full_name, name].find(nonEmpty) ?? email.split("@")[0],
    avatarUrl: [avatar_url, picture].find(nonEmpty) ?? null,
  };
}

/** Signs the current session out on this device (Server Actions and Route Handlers only: it sets cookies). */
export async function signOutLocal() {
  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("Sign out failed", error.code || error.name);
}

/** Only allow redirects to paths on this site. */
export function safeNext(
  value: FormDataEntryValue | string | null | undefined,
) {
  const next = typeof value === "string" ? value : "";
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\n\r\t]/.test(next))
    return "/";

  const base = "https://dashboard.invalid";
  const url = new URL(next, base);
  if (url.origin !== base || url.pathname.startsWith("//")) return "/";
  return url.pathname + url.search + url.hash;
}

export const GOOGLE_CALLBACK_PATH = "/auth/callback";
export const GOOGLE_ATTEMPT_COOKIE = "bio-link-google-attempt";

export const AUTH_LINK_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "origin",
};

export function dashboardOrigin() {
  // DASHBOARD_URL wins; without it only a Production deploy may fall back to the live site, so local logins stay local.
  // Locally, `next dev` stores the port it actually listens on in PORT (also when 3000 is busy), so each worktree's
  // dev server gets its own callback.
  return new URL(
    process.env.DASHBOARD_URL ||
      (process.env.VERCEL_ENV === "production"
        ? "https://eos-linktree.vercel.app"
        : `http://localhost:${process.env.PORT || 3000}`),
  ).origin;
}

export function authRedirect(path: string, status: 303 | 307) {
  return NextResponse.redirect(new URL(safeNext(path), dashboardOrigin()), {
    status,
    headers: AUTH_LINK_HEADERS,
  });
}

export function googleLoginError(next: string, error = "google") {
  const query = new URLSearchParams({ error });
  if (next !== "/") query.set("next", next);
  return `/login?${query}`;
}
