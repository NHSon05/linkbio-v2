import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isValidGlobalSlug, suggestSlug } from "@/lib/slug";
import { editorSection, workspaceUrl } from "@/lib/dashboard-url";
import { Panel } from "@/components/dashboard/panel";
import { SocialPagePicker } from "@/components/dashboard/picker";
import { CreatePageDialog } from "@/components/dashboard/workspace/create-page";
import { WorkspaceShell } from "@/components/dashboard/workspace/navigation";
import { getSupabaseEnv, requireActiveUser } from "@/lib/auth";
import {
  getVisiblePageSlug,
  listAllLinktrees,
  listLinktreePresets,
  listMySocialPages,
  resolveSocialPage,
} from "@/lib/pages";

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<main className="p-8 text-sm">Đang tải…</main>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * V2-24c: `/` is the social page picker, `/?page=<page id>` and `/?social=<social page id>` resolve to
 * the current editor address. The Social Page link opens creation when it has no Linktree.
 */
async function Dashboard({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  if (!getSupabaseEnv()) {
    return (
      <main className="p-8 text-sm">Thêm cấu hình Supabase vào .env.</main>
    );
  }
  // V2-24d: signed in and an active, whitelisted Eosoft user, checked on every request.
  const user = await requireActiveUser();
  const email = user.email ?? "";
  const params = await searchParams;
  let pageId = first(params.page);
  const socialId = first(params.social);

  if (!pageId && socialId) {
    const target = await resolveSocialPage(socialId, user.id);
    if (target.kind === "missing") return <NotFound email={email} />;
    if (target.kind === "create") {
      const presets = await listLinktreePresets();
      const name = target.fullname || "Trang mạng xã hội";
      return (
        <WorkspaceShell email={email} view="home" saving={false}>
          <Panel title={name} hint={target.platform ?? undefined}>
            {presets.length ? (
              <CreatePageDialog
                key={target.socialPageId}
                socialPageId={target.socialPageId}
                socialPageName={name}
                suggestedSlug={suggestSlug(name)}
                presets={presets}
              />
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                Chưa tải được mẫu Linktree. Hãy tải lại trang để thử lại.
              </p>
            )}
          </Panel>
        </WorkspaceShell>
      );
    }
    pageId = target.pageId;
  }

  const view = editorSection(first(params.tab));
  if (pageId) {
    const slug = await getVisiblePageSlug(pageId);
    if (!slug) return <NotFound email={email} />;
    redirect(workspaceUrl(view, slug));
  }
  const legacySlug = first(params.slug);
  if (legacySlug) {
    if (!isValidGlobalSlug(legacySlug)) return <NotFound email={email} />;
    redirect(workspaceUrl(view, legacySlug));
  }

  const [mine, all] = await Promise.all([
    listMySocialPages(),
    listAllLinktrees(),
  ]);
  return (
    <WorkspaceShell email={email} view="home" saving={false} fullWidth>
      <SocialPagePicker mine={mine} all={all} />
    </WorkspaceShell>
  );
}

/** A page or social page the caller cannot reach looks the same as one that does not exist. */
function NotFound({ email }: { email: string }) {
  return (
    <WorkspaceShell email={email} view="home" saving={false}>
      <div className="grid max-w-3xl gap-5">
        <h1 className="workspace-title">Không tìm thấy trang</h1>
        <Panel
          title="Trang không tồn tại hoặc bạn không có quyền"
          hint="Trang có thể đã bị xóa, bị ẩn, hoặc không còn được giao cho bạn. Chọn một trang khác trong danh sách."
        />
      </div>
    </WorkspaceShell>
  );
}
