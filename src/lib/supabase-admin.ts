import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DB_SCHEMA, getSupabaseEnv } from "@/lib/auth";

/**
 * Secret-key (service_role) client for trusted server code only. V2-24d: its one use is the public read,
 * linktree_get_published_page(), which only service_role may call (published.ts and the proxy lookup in
 * exists.ts). Never use it for user requests that RLS should check. `server-only` makes any import from a
 * Client Component a build error, so SUPABASE_SECRET_KEY never reaches a browser bundle. Returns null when the
 * secret is not configured.
 */
export function createAdminClient() {
  const env = getSupabaseEnv();
  // NEXT_SUPABASE_SECRET_KEY: older local name; prefer SUPABASE_SECRET_KEY.
  const secret =
    process.env.SUPABASE_SECRET_KEY || process.env.NEXT_SUPABASE_SECRET_KEY;
  if (!env || !secret) return null;
  return createClient(env.url, secret, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
