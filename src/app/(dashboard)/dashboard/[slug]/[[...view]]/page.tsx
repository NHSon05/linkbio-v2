import { notFound } from "next/navigation";
import { Suspense } from "react";
import Editor from "@/components/dashboard/editor";
import {
  dashboardAccount,
  dashboardOrigin,
  requireActiveUser,
} from "@/lib/auth";
import { parseWorkspacePath } from "@/lib/dashboard-url";
import { getPageTraffic, loadPageDraft } from "@/lib/pages";

type Route = "/dashboard/[slug]/[[...view]]";

export default function Page({ params }: PageProps<Route>) {
  return (
    <Suspense fallback={<main className="p-8 text-sm">Đang tải…</main>}>
      <ProtectedEditor params={params} />
    </Suspense>
  );
}

async function ProtectedEditor({ params }: Pick<PageProps<Route>, "params">) {
  const { slug, view = [] } = await params;
  const route = parseWorkspacePath(["", "dashboard", slug, ...view].join("/"));
  if (!route) notFound();

  const user = await requireActiveUser();
  // Resolve the editable address with the caller's RLS, then mutate by immutable ID.
  const page = await loadPageDraft(route.slug, "slug");
  if (!page) notFound();
  const traffic = await getPageTraffic(page.id);

  return (
    <Editor
      key={page.id + page.site.slug}
      account={dashboardAccount(user)}
      landingUrl={dashboardOrigin()}
      page={page}
      traffic={traffic}
    />
  );
}
