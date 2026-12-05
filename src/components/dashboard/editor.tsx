"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Redo2, Undo2 } from "lucide-react";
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
import { parseWorkspacePath } from "@/lib/dashboard-url";
import { SitePreview } from "@/components/dashboard/workspace/preview";
import type { UpdateDraft } from "@/components/dashboard/workspace/products";
import { PageSettings } from "@/components/dashboard/workspace/page-settings";
import { UploadPage } from "@/components/dashboard/workspace/image-field";
import { locate, moveTo } from "@/lib/elements/list";
import {
  historyShortcut,
  record,
  redo,
  startHistory,
  undo,
} from "@/lib/history";
import {
  createDraftSaver,
  NETWORK_ERROR,
  type SaverState,
} from "@/lib/draft-saver";

const headings = {
  home: "Tổng quan",
  bio: "Nội dung",
  slug: "Design",
  website: "Website",
  products: "Nội dung",
};

/** Quiet time after the last edit before the draft saves itself. */
const AUTOSAVE_MS = 1000;

/**
 * Dashboard editor of one Linktree (V2-24c): the v2 draft (V2-57) saves itself through linktree_save_draft()
 * (FE-04) a moment after each edit; "Lưu nháp" saves at once. Everyone who can open a page (holder of its social page, or elevated) has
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
  // The draft with its undo/redo steps.
  const [history, setHistory] = useState(() => startHistory(page.site));
  const draft = history.present;
  const [live, setLive] = useState(page.live);
  // Explicit save/publish; autosave runs in the background and never locks the editor.
  const [saving, setSaving] = useState(false);
  const [saverState, setSaverState] = useState<SaverState<PageView>>({
    saved: page.site,
    revision: page.revision,
    saving: false,
    conflict: null,
  });
  const [saver] = useState(() =>
    createDraftSaver<PageView>({
      saved: page.site,
      revision: page.revision,
      delay: AUTOSAVE_MS,
      // The slug is the page's address, not part of its config.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      save: (revision, { slug: _, ...config }) =>
        saveDraft(page.id, revision, config),
      onChange: setSaverState,
      onError: (message) => toast.error(message),
    }),
  );
  const { saved, revision, conflict } = saverState;
  const autosaving = saverState.saving && !saving;
  // V2-57: the element open in the list, outlined in the preview.
  const [selected, setSelected] = useState<string | null>(null);
  const locked = saving;
  // A draft that didn't parse on load (pages.ts shows a stand-in) counts as unsaved until something is saved, so
  // "Xuất bản" saves the stand-in first and never ships it.
  const invalid = page.invalid && revision === page.revision;
  const edited = JSON.stringify(saved) !== JSON.stringify(draft);
  const dirty = invalid || edited;
  const upToDate = !dirty && live?.revision === revision;

  // Autosave a moment after each edit (and undo/redo step); a pending one still runs when the editor closes.
  useEffect(() => saver.schedule(draft), [saver, draft]);
  useEffect(() => () => saver.dispose(), [saver]);

  const update: UpdateDraft = (fn) => {
    if (locked) return;
    setHistory((h) => {
      const next = structuredClone(h.present);
      fn(next);
      return record(h, next, Date.now());
    });
  };
  const canUndo = history.past.length > 0 && !locked;
  const canRedo = history.future.length > 0 && !locked;
  const stepBack = () => canUndo && setHistory(undo);
  const stepForward = () => canRedo && setHistory(redo);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      const action = historyShortcut(e);
      if (!action) return;
      e.preventDefault();
      if (action === "undo") stepBack();
      else stepForward();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  // Clicking the page background clears the selected card; cards, preview blocks and open menus/dialogs keep it.
  useEffect(() => {
    function pointerdown(e: PointerEvent) {
      const target = e.target as Element | null;
      if (
        !target?.closest(
          "[data-element-id],[data-preview-block],[role=dialog],[role=menu],[role=listbox],[data-radix-popper-content-wrapper],[data-sonner-toaster]",
        )
      )
        setSelected(null);
    }
    document.addEventListener("pointerdown", pointerdown);
    return () => document.removeEventListener("pointerdown", pointerdown);
  }, []);
  function reorderPreview(id: string, overId: string) {
    update((current) => {
      const from = locate(current.elements, id);
      const to = locate(current.elements, overId);
      if (from && to && from.parent === to.parent)
        current.elements = moveTo(current.elements, id, to.parent, to.index);
    });
    setSelected(id);
  }
  async function run(task: (current: PageView) => Promise<void>) {
    if (saving) return;
    setSaving(true);
    try {
      await task(draft);
    } catch {
      toast.error(NETWORK_ERROR);
    } finally {
      setSaving(false);
    }
  }
  const save = () =>
    run(async (current) => {
      // Forced only for the stand-in of a broken stored draft; a draft an autosave just sent is not resent.
      if (await saver.saveNow(current, invalid))
        toast.success("Đã lưu bản nháp.");
    });
  // PUB-01: unsaved edits are saved first (after any running autosave), so visitors see what the preview shows.
  const publish = () =>
    run(async (current) => {
      const published = await saver.saveNow(current, invalid);
      if (!published) return;
      const result = await publishPage(page.id, published);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setLive({ revision: published, site: current });
      toast.success("Đã xuất bản /" + slug);
    });
  // Conflict recovery: keep this tab's edits by saving them over the newer draft.
  const keepMine = () =>
    run(async (current) => {
      if (await saver.overwrite(current)) toast.success("Đã lưu bản của bạn.");
    });

  // Closing the tab before the autosave would drop the last edit: ask first.
  useEffect(() => {
    if (!dirty && !saverState.saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saverState.saving]);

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
          <PageSettings
            pageId={page.id}
            slug={slug}
            published={!!live}
            dirty={edited}
            saving={saving}
          />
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
              {/* Content and preview side by side in equal halves from lg; stacked below. */}
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
                <div className="grid min-w-0 gap-5 lg:flex-1 lg:basis-0">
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
                        selected={selected}
                        onSelect={setSelected}
                      />
                    )}
                  </UploadPage>
                </div>
                <div className="flex min-w-0 flex-col gap-5 lg:min-w-[310px] lg:flex-1 lg:basis-0 lg:self-stretch">
                  <div className="min-w-0 lg:sticky lg:top-20">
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
              <footer className="sticky bottom-0 z-5 flex flex-wrap items-center gap-2 rounded-lg border bg-card/95 px-3 py-2 shadow-soft backdrop-blur-sm">
                {conflict && (
                  <div
                    role="alert"
                    className="flex w-full flex-wrap items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    <span className="mr-auto">
                      Trang có bản mới hơn (lưu ở nơi khác hoặc trước đó). Tự
                      lưu đã dừng, thay đổi của bạn vẫn còn ở đây. Lưu đè sẽ
                      thay thế bản mới hơn.
                    </span>
                    {/* Reloading is the safe default: this tab may be a stale copy (browser Back). */}
                    <Button
                      size="sm"
                      disabled={saving}
                      onClick={() => window.location.reload()}
                    >
                      Tải bản mới
                    </Button>
                    {conflict.latestRevision !== undefined && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={keepMine}
                      >
                        Lưu đè bằng bản của tôi
                      </Button>
                    )}
                  </div>
                )}
                <StatusPill dirty={!upToDate}>
                  {invalid
                    ? "Bản nháp đã lưu bị lỗi · lưu lại để sửa"
                    : autosaving
                      ? "Đang lưu…"
                      : dirty
                        ? "Có thay đổi chưa lưu"
                        : upToDate
                          ? "Đã xuất bản"
                          : live
                            ? "Đã lưu · có thay đổi chưa xuất bản"
                            : "Đã lưu · chưa xuất bản"}
                </StatusPill>
                <div className="ml-auto flex flex-wrap gap-1.5">
                  <Button
                    variant="ghost"
                    title="Hoàn tác (⌘Z)"
                    aria-label="Hoàn tác"
                    size="icon"
                    disabled={!canUndo}
                    onClick={stepBack}
                  >
                    <Undo2 />
                  </Button>
                  <Button
                    variant="ghost"
                    title="Làm lại (⇧⌘Z)"
                    aria-label="Làm lại"
                    size="icon"
                    disabled={!canRedo}
                    onClick={stepForward}
                  >
                    <Redo2 />
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!dirty || saving || !!conflict}
                    onClick={save}
                  >
                    {saving ? "Đang lưu…" : "Lưu nháp"}
                  </Button>
                  <Button
                    disabled={upToDate || saving || !!conflict}
                    onClick={publish}
                  >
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
