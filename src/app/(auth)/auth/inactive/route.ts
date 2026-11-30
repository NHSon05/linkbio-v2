import {
  authRedirect,
  createSessionClient,
  INACTIVE_LOGIN,
  isActiveAppUser,
} from "@/lib/auth";

/**
 * V2-24d: the dashboard sends signed-in users who are not active Eosoft users here, because a Server Component
 * cannot clear the session cookies. The check runs again, so a link to this route cannot sign out an active
 * user; anyone else (inactive, not whitelisted, or a failed check) is signed out and sees the message on /login.
 */
export async function GET() {
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return authRedirect("/login", 303);
  if ((await isActiveAppUser(supabase)) === true) return authRedirect("/", 303);
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("Sign out failed", error.code || error.name);
  return authRedirect(INACTIVE_LOGIN, 303);
}
