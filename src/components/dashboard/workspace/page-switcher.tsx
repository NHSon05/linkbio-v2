"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Plus, Settings2 } from "lucide-react";
import { Popover } from "radix-ui";
import { listWorkspaceSlugs } from "@/app/(dashboard)/actions";
import { BrandLoading } from "@/components/brand-loading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { workspaceUrl, type Section } from "@/lib/dashboard-url";
import { slugify } from "@/lib/slug";

type Props = {
  slug: string;
  settings: ReactNode;
  view: Section;
  dirty: boolean;
  saving: boolean;
};

export function WorkspacePageSwitcher({
  slug,
  settings,
  view,
  dirty,
  saving,
}: Props) {
  const warning = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [slugs, setSlugs] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<{ href: string; label: string } | null>(
    null,
  );

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      return;
    }
    if (slugs || loading) return;
    setFailed(false);
    setLoading(true);
    listWorkspaceSlugs()
      .then(setSlugs, () => setFailed(true))
      .finally(() => setLoading(false));
  }

  function choose(href: string, label: string, preventDefault: () => void) {
    if (dirty) {
      preventDefault();
      setOpen(false);
      setTarget({ href, label });
    } else {
      changeOpen(false);
    }
  }

  const term = slugify(query);
  const matches = slugs?.filter(
    (entry) => entry !== slug && entry.includes(term),
  );

  return (
    <>
      <Popover.Root open={open} onOpenChange={changeOpen}>
        <Popover.Trigger asChild>
          <Button
            ref={trigger}
            variant="secondary"
            disabled={saving}
            className="ml-auto max-w-[45%] gap-2"
            aria-label={`Đổi trang. Đang sửa /${slug}`}
            title="Đổi trang"
          >
            <span className="size-2 shrink-0 rounded-full bg-brand" />
            <span className="truncate">/{slug}</span>
            <ChevronDown />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={8}
            collisionPadding={8}
            aria-label="Đổi trang"
            className="z-50 grid w-80 max-w-[calc(100vw-1rem)] gap-2 rounded-lg border bg-popover p-2 text-popover-foreground shadow-md"
            onCloseAutoFocus={(event) => {
              if (target || settingsOpen) event.preventDefault();
            }}
          >
            <Input
              type="search"
              aria-label="Tìm trang"
              placeholder="Tìm theo slug…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {matches?.length ? (
              <ul className="max-h-[min(45dvh,18rem)] overflow-y-auto">
                {matches.map((entry) => {
                  const href = workspaceUrl(view, entry);
                  return (
                    <li key={entry}>
                      <Button
                        asChild
                        variant="ghost"
                        className="w-full justify-start"
                      >
                        <Link
                          href={href}
                          prefetch={false}
                          onNavigate={(event) =>
                            choose(href, `/${entry}`, () =>
                              event.preventDefault(),
                            )
                          }
                        >
                          /{entry}
                        </Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : !failed && !slugs ? (
              <BrandLoading
                className="px-2 py-1"
                label="Đang tải danh sách trang…"
              />
            ) : (
              <p
                role="status"
                className="px-2 py-1 text-sm text-muted-foreground"
              >
                {failed
                  ? "Chưa tải được danh sách. Mở lại để thử lại."
                  : "Không có trang phù hợp."}
              </p>
            )}
            <div className="grid gap-1 border-t pt-2">
              <Button asChild variant="ghost" className="w-full justify-start">
                <Link
                  href="/?create=1"
                  prefetch={false}
                  onNavigate={(event) =>
                    choose("/?create=1", "màn tạo Linktree", () =>
                      event.preventDefault(),
                    )
                  }
                >
                  <Plus /> Tạo Linktree
                </Link>
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  changeOpen(false);
                  setSettingsOpen(true);
                }}
              >
                <Settings2 /> Quản lý trang
              </Button>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          className="sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Quản lý trang</DialogTitle>
          </DialogHeader>
          {settings}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!target}
        onOpenChange={(next) => {
          if (!next) setTarget(null);
        }}
      >
        {target && (
          <DialogContent aria-describedby={warning}>
            <DialogHeader>
              <DialogTitle>Bỏ thay đổi chưa lưu?</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <DialogDescription id={warning}>
                Thay đổi chưa lưu sẽ mất khi chuyển sang {target.label}.
              </DialogDescription>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                autoFocus
                onClick={() => {
                  setTarget(null);
                  setOpen(true);
                }}
              >
                Tiếp tục sửa
              </Button>
              <Button asChild variant="destructive">
                <Link
                  href={target.href}
                  prefetch={false}
                  onNavigate={() => setTarget(null)}
                >
                  Bỏ thay đổi và chuyển
                </Link>
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
