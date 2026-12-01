"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { publishPage, saveDraft } from "@/app/(dashboard)/actions";
import type { DashboardAccount } from "@/lib/auth";
import type { PageDraft, PageTraffic } from "@/lib/pages";
import type { PageView } from "@/lib/schemas/to-v2";
import { Panel, StatusPill } from "@/components/dashboard/panel";
import { Button } from "@/components/ui/button";
import { Design } from "@/components/dashboard/workspace/design";
import { ContentPage } from "@/components/dashboard/workspace/content";
import { HomeOverview } from "@/components/dashboard/workspace/home";
import { WorkspaceShell } from "@/components/dashboard/workspace/navigation";
import { navigateWorkspace, parseWorkspacePath } from "@/lib/dashboard-url";
import { SitePreview } from "@/components/dashboard/workspace/preview";
import type { UpdateDraft } from "@/components/dashboard/workspace/products";
import { PageSettings } from "@/components/dashboard/workspace/page-settings";
import { UploadPage } from "@/components/dashboard/workspace/image-field";
import { locate, moveTo } from "@/lib/elements/list";

const headings = {
  home: "Tổng quan",
  bio: "Nội dung",
  slug: "Design",
  website: "Website",
  products: "Nội dung",
};

/**
 * Dashboard editor of one Linktree (V2-24c): the v2 draft (V2-57) lives in state until "Lưu nháp" calls
 * linktree_save_draft() (FE-04). Everyone who can open a page (holder of its social page, or elevated) has
 * full rights on it; the database checks access on every call.
 */
export default function Editor({
  account,
  landingUrl,
  page,
  traffic,
}: {
  account: DashboardAccount;
  landingUrl: string;
  page: PageDraft;
  /** Null when analytics could not be loaded. */
  traffic: PageTraffic | null;
}) {
  const view = parseWorkspacePath(usePathname())?.view ?? "home";
  const slug = page.site.slug;
  const [saved, setSaved] = useState<PageView>(page.site);
  const [draft, setDraft] = useState<PageView>(page.site);
  const [revision, setRevision] = useState(page.revision);
  // A draft that didn't parse on load (pages.ts shows a stand-in): unsaved until the stand-in is saved.
  const [invalid, setInvalid] = useState(page.invalid);
  const [live, setLive] = useState(page.live);
  const [saving, setSaving] = useState(false);
  // V2-57: the element open in the list, outlined in the preview.
  const [selected, setSelected] = useState<string | null>(null);
  const locked = saving;
  // An invalid stored draft counts as unsaved, so "Xuất bản" saves the stand-in first and never ships it.
  const edited = JSON.stringify(saved) !== JSON.stringify(draft);
  const dirty = invalid || edited;
  const upToDate = !dirty && live?.revision === revision;

  const update: UpdateDraft = (fn) => {
    if (locked) return;
    setDraft((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  };
  function reorderPreview(id: string, overId: string) {
    update((current) => {
      const from = locate(current.elements, id);
      const to = locate(current.elements, overId);
      if (from && to && from.parent === to.parent)
        current.elements = moveTo(current.elements, id, to.parent, to.index);
    });
    setSelected(id);
  }
  /** Saves the current draft; returns its revision, or undefined after showing the error. */
  async function persist(current: PageView) {
    // The slug is the page's address, not part of its config.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { slug: _, ...config } = current;
    const result = await saveDraft(page.id, revision, config);
    if ("error" in result) {
      toast.error(result.error);
      return undefined;
    }
    setRevision(result.revision);
    setSaved(current);
    setInvalid(false);
    return result.revision;
  }
  async function run(task: (current: PageView) => Promise<void>) {
    if (saving) return;
    setSaving(true);
    try {
      await task(draft);
    } catch {
      toast.error("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }
  const save = () =>
    run(async (current) => {
      if (await persist(current)) toast.success("Đã lưu bản nháp.");
    });
  // PUB-01: unsaved edits are saved first, so visitors see exactly what the preview shows.
  const publish = () =>
    run(async (current) => {
      const published = dirty ? await persist(current) : revision;
      if (!published) return;
      const result = await publishPage(page.id, published);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setLive({ revision: published, site: current });
      toast.success("Đã xuất bản /" + slug);
    });

  const designView = view === "slug";
  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="workspace-title">{headings[view]}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {draft.profile.title} · /{slug}
        </p>
      </div>
      {view === "website" && live && (
        <Button asChild>
          <Link href={"/" + slug} target="_blank" rel="noreferrer">
            Mở trang công khai
            <ArrowUpRight />
          </Link>
        </Button>
      )}
    </div>
  );

  return (
    <WorkspaceShell
      account={account}
      page={{
        slug,
        settings: (
          <fieldset disabled={locked} className="min-w-0">
            <PageSettings
              pageId={page.id}
              slug={slug}
              published={!!live}
              dirty={edited}
            />
          </fieldset>
        ),
      }}
      view={view}
      saving={saving}
      dirty={dirty}
    >
      {view === "home" ? (
        <HomeOverview
          site={draft}
          live={live?.site ?? null}
          landingUrl={landingUrl}
          traffic={traffic}
          dirty={dirty}
        />
      ) : (
        <div className="grid gap-5">
          {view === "website" && heading}
          {view === "website" ? (
            live ? (
              <SitePreview
                key={"published-" + slug}
                site={live.site}
                landingUrl={landingUrl}
                published
              />
            ) : (
              <Panel
                title="Trang chưa được xuất bản"
                hint={`Bấm "Xuất bản" để trang xuất hiện tại /${slug}.`}
              />
            )
          ) : (
            <>
              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(310px,1fr)]">
                <div className="grid min-w-0 gap-5">
                  {heading}
                  {/* FE-05: uploads go to this page's folder. */}
                  <UploadPage value={page.id}>
                    {designView ? (
                      <fieldset
                        disabled={locked}
                        className="grid min-w-0 gap-4"
                        aria-label="Thiết kế trang"
                      >
                        <Design draft={draft} update={update} locked={locked} />
                      </fieldset>
                    ) : (
                      <ContentPage
                        draft={draft}
                        update={update}
                        locked={locked}
                        landingUrl={landingUrl}
                        tab={view === "products" ? "shop" : "links"}
                        onTab={(next) =>
                          navigateWorkspace(
                            next === "shop" ? "products" : "bio",
                            slug,
                          )
                        }
                        selected={selected}
                        onSelect={setSelected}
                      />
                    )}
                  </UploadPage>
                </div>
                <div className="flex min-w-0 flex-col gap-5 xl:self-stretch">
                  <div className="min-w-0 xl:sticky xl:top-20">
                    <SitePreview
                      site={draft}
                      landingUrl={landingUrl}
                      onReorder={reorderPreview}
                      dragDisabled={locked}
                      selected={
                        view === "bio" ? (selected ?? undefined) : undefined
                      }
                    />
                  </div>
                </div>
              </div>
              <footer className="sticky bottom-0 z-[5] flex flex-wrap items-center gap-2 rounded-lg border bg-card/95 px-3 py-2 shadow-soft backdrop-blur-sm">
                <StatusPill dirty={!upToDate}>
                  {invalid
                    ? "Bản nháp đã lưu bị lỗi · lưu lại để sửa"
                    : dirty
                      ? "Có thay đổi chưa lưu"
                      : upToDate
                        ? "Đã xuất bản"
                        : live
                          ? "Đã lưu · có thay đổi chưa xuất bản"
                          : "Đã lưu · chưa xuất bản"}
                </StatusPill>
                <div className="ml-auto flex flex-wrap gap-1.5">
                  {dirty && (
                    <Button
                      variant="ghost"
                      title="Bỏ thay đổi"
                      aria-label="Bỏ thay đổi"
                      size="icon"
                      disabled={saving}
                      onClick={() => setDraft(saved)}
                    >
                      <Undo2 />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={!dirty || saving}
                    onClick={save}
                  >
                    {saving ? "Đang lưu…" : "Lưu nháp"}
                  </Button>
                  <Button disabled={upToDate || saving} onClick={publish}>
                    {saving ? "Đang xử lý…" : "Xuất bản"}
                  </Button>
                </div>
              </footer>
            </>
          )}
        </div>
      )}
    </WorkspaceShell>
  );
}
