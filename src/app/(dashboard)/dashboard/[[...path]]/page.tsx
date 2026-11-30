import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { suggestSlug } from "@/lib/slug";
import Editor from "@/components/dashboard/editor";
import {
  dashboardOrigin,
  getSupabaseEnv,
  getUsername,
  requireUser,
} from "@/lib/auth";
import {
  atLeast,
  getMembership,
  listPageDrafts,
  listPageTraffic,
} from "@/lib/pages";
import { parseWorkspacePath, workspaceUrl } from "@/lib/dashboard-url";

/** /dashboard[/{slug}[/{view}]]: one route, so section switches (history.pushState) keep Editor mounted. */
export default function Page({ params }: PageProps<"/dashboard/[[...path]]">) {
  return (
    <Suspense fallback={<main className="p-8 text-sm">Đang tải…</main>}>
      <Dashboard params={params} />
    </Suspense>
  );
}

async function Dashboard({
  params,
}: Pick<PageProps<"/dashboard/[[...path]]">, "params">) {
  const { path = [] } = await params;
  const route = parseWorkspacePath(["", "dashboard", ...path].join("/"));
  if (!route) notFound();
  if (!getSupabaseEnv()) {
    return (
      <main className="p-8 text-sm">Thêm cấu hình Supabase vào .env.</main>
    );
  }
  const user = await requireUser();
  // ON-01: onboarding (claiming a username) still comes before the dashboard.
  const username = await getUsername(user.id);
  if (!username) redirect("/onboarding");
  const [pages, traffic, { role }] = await Promise.all([
    listPageDrafts(),
    listPageTraffic(),
    getMembership(user.id),
  ]);
  // listPageDrafts() reads through RLS, so a slug missing here is not the user's (or does not exist).
  if (route.slug && !pages.some((page) => page.site.slug === route.slug))
    notFound();
  if (!route.slug && pages.length)
    redirect(workspaceUrl("home", pages[0].site.slug));
  return (
    // Remount when pages are created, renamed or deleted so local drafts reset.
    <Editor
      key={user.id + pages.map((page) => page.id + page.site.slug).join()}
      email={user.email ?? ""}
      landingUrl={dashboardOrigin()}
      pages={pages}
      traffic={traffic}
      // V2-11d: only hides controls; every action and RPC checks the role again.
      can={{ edit: atLeast(role, "editor"), manage: atLeast(role, "admin") }}
      suggestedSlug={suggestSlug(
        String(
          user.user_metadata?.full_name || user.user_metadata?.name || username,
        ),
      )}
    />
  );
}
