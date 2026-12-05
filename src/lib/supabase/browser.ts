import { createBrowserClient } from "@supabase/ssr";

/** The signed-in user's Supabase client in the browser (RLS applies); null when the public env is missing. */
export function createBrowserSupabase() {
  // Literal process.env reads so Next inlines them into the client bundle.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key, { db: { schema: "linktree" } });
}
