"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import { listWorkspaceSlugs } from "@/app/(dashboard)/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { workspaceUrl, type Section } from "@/lib/dashboard-url";
import { slugify } from "@/lib/slug";

type Props = {
  slug: string;
  view: Section;
  dirty: boolean;
  saving: boolean;
};

export function WorkspacePageSwitcher({ slug, view, dirty, saving }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          disabled={saving}
          className="ml-auto max-w-[45%] gap-2 rounded-full bg-muted px-3"
          aria-label={`Đổi trang. Đang sửa /${slug}`}
          title="Đổi trang"
        >
          <span className="size-2 shrink-0 rounded-full bg-brand" />
          <span className="truncate">/{slug}</span>
          <ChevronsUpDown />
        </Button>
      </DialogTrigger>
      {open && (
        <PageSwitchDialog
          slug={slug}
          view={view}
          dirty={dirty}
          close={() => setOpen(false)}
        />
      )}
    </Dialog>
  );
}

function PageSwitchDialog({
  slug,
  view,
  dirty,
  close,
}: Omit<Props, "saving"> & { close: () => void }) {
  const warning = useId();
  const [query, setQuery] = useState("");
  const [slugs, setSlugs] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    let closed = false;
    listWorkspaceSlugs().then(
      (rows) => {
        if (!closed) setSlugs(rows);
      },
      () => {
        if (!closed) setFailed(true);
      },
    );
    return () => {
      closed = true;
    };
  }, []);

  const term = slugify(query);
  const matches = slugs?.filter(
    (entry) => entry !== slug && entry.includes(term),
  );

  return (
    <DialogContent
      className="sm:max-w-md"
      aria-describedby={target ? warning : undefined}
    >
      <DialogHeader>
        <DialogTitle>
          {target ? "Bỏ thay đổi chưa lưu?" : "Đổi trang"}
        </DialogTitle>
        {target && (
          <DialogDescription id={warning}>
            Thay đổi chưa lưu sẽ mất khi chuyển sang /{target}.
          </DialogDescription>
        )}
      </DialogHeader>
      {target ? (
        <DialogFooter>
          <Button variant="outline" autoFocus onClick={() => setTarget(null)}>
            Tiếp tục sửa
          </Button>
          <Button asChild variant="destructive">
            <Link
              href={workspaceUrl(view, target)}
              prefetch={false}
              onNavigate={close}
            >
              Bỏ thay đổi và chuyển
            </Link>
          </Button>
        </DialogFooter>
      ) : (
        <>
          <Input
            autoFocus
            type="search"
            aria-label="Tìm trang"
            placeholder="Tìm theo slug…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {matches?.length ? (
            <ul className="max-h-[min(55dvh,24rem)] overflow-y-auto">
              {matches.map((entry) => (
                <li key={entry}>
                  <Button
                    asChild
                    variant="ghost"
                    className="w-full justify-start"
                  >
                    <Link
                      href={workspaceUrl(view, entry)}
                      prefetch={false}
                      onNavigate={(event) => {
                        if (dirty) {
                          event.preventDefault();
                          setTarget(entry);
                        } else {
                          close();
                        }
                      }}
                    >
                      /{entry}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          ) : failed ? (
            <p role="alert" className="text-muted-foreground">
              Không tải được danh sách trang. Hãy mở lại để thử lại.
            </p>
          ) : (
            <p role="status" className="text-muted-foreground">
              {matches ? "Không có trang phù hợp." : "Đang tải…"}
            </p>
          )}
        </>
      )}
    </DialogContent>
  );
}
