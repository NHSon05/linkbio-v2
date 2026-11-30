import { Suspense } from "react";
import { suggestSlug } from "@/lib/slug";
import Editor from "@/components/dashboard/editor";
import { Panel } from "@/components/dashboard/panel";
import { SocialPagePicker } from "@/components/dashboard/picker";
import { CreatePage } from "@/components/dashboard/workspace/create-page";
import { WorkspaceShell } from "@/components/dashboard/workspace/navigation";
import { dashboardOrigin, getSupabaseEnv, requireActiveUser } from "@/lib/auth";
import {
  getPageTraffic,
  listAllLinktrees,
  listMySocialPages,
  loadPageDraft,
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
 * V2-24c: `/` is the social page picker, `/?page=<page id>` the editor of one Linktree and `/?social=<social page
 * id>` (V2-22a deep link) the editor of that social page's Linktree, or its create form when it has none.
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
      return (
        <WorkspaceShell email={email} view="home" saving={false}>
          <div className="grid max-w-3xl gap-5">
            <h1 className="workspace-title">Tạo Linktree</h1>
            <Panel
              title={target.fullname || "Trang mạng xã hội"}
              hint={
                (target.platform ? target.platform + " · " : "") +
                "Chọn mẫu và slug. Linktree sẽ có địa chỉ /{slug}."
              }
            >
              <CreatePage
                socialPageId={target.socialPageId}
                suggestedSlug={suggestSlug(target.fullname || "")}
              />
            </Panel>
          </div>
        </WorkspaceShell>
      );
    }
    pageId = target.pageId;
  }

  if (pageId) {
    const [page, traffic] = await Promise.all([
      loadPageDraft(pageId),
      getPageTraffic(pageId),
    ]);
    if (!page) return <NotFound email={email} />;
    return (
      // Remount when the page is renamed so local drafts reset.
      <Editor
        key={page.id + page.site.slug}
        email={email}
        landingUrl={dashboardOrigin()}
        page={page}
        traffic={traffic}
      />
    );
  }

  const [mine, all] = await Promise.all([
    listMySocialPages(),
    listAllLinktrees(),
  ]);
  return (
    <WorkspaceShell email={email} view="home" saving={false}>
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
