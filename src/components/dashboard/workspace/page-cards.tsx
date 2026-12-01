"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { listWorkspaceCards } from "@/app/(dashboard)/actions";
import { initials } from "@/components/dashboard/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { navigateWorkspace, workspaceUrl } from "@/lib/dashboard-url";
import type { WorkspaceCard } from "@/lib/workspace-card";

export function WorkspacePageCards({
  current,
  landingUrl,
  dirty,
}: {
  current: WorkspaceCard;
  landingUrl: string;
  dirty: boolean;
}) {
  const [otherPages, setOtherPages] = useState<
    WorkspaceCard[] | "failed" | null
  >(null);

  useEffect(() => {
    let active = true;
    listWorkspaceCards(current.slug).then(
      (pages) => {
        if (active) setOtherPages(pages);
      },
      () => {
        if (active) setOtherPages("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [current.slug]);

  function confirmLeaving() {
    return !dirty || window.confirm("Rời trang và bỏ thay đổi chưa lưu?");
  }

  const cards = [current, ...(Array.isArray(otherPages) ? otherPages : [])];
  return (
    <section
      aria-labelledby="workspace-page-cards"
      className="grid min-w-0 gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="workspace-page-cards" className="text-xl font-semibold">
          Linktree của bạn
        </h2>
        <Button asChild variant="outline">
          <Link
            href="/"
            prefetch={false}
            onNavigate={(event) => {
              if (!confirmLeaving()) event.preventDefault();
            }}
          >
            Xem tất cả
          </Link>
        </Button>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4">
        {cards.map((card) => (
          <li key={card.slug} className="min-w-0">
            <Card className="h-full gap-3 border p-3 shadow-none">
              <CardImage card={card} landingUrl={landingUrl} />
              <div className="grid gap-1 px-1">
                <h3
                  className="truncate text-base font-semibold"
                  title={card.title}
                >
                  {card.title}
                </h3>
                <p className="truncate text-xs text-muted-foreground">
                  /{card.slug}
                </p>
                <p className="text-sm text-muted-foreground">
                  {card.links} liên kết{card.hasShop && " · Cửa hàng"}
                  {!card.published && " · Chưa xuất bản"}
                </p>
              </div>
              <div className="mt-auto flex justify-end gap-2">
                {card.published && (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`Sao chép liên kết ${card.title}`}
                    title="Sao chép liên kết"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          new URL(`/${card.slug}`, landingUrl).href,
                        );
                        toast.success("Đã sao chép liên kết.");
                      } catch {
                        toast.error("Chưa sao chép được liên kết.");
                      }
                    }}
                  >
                    <Copy />
                  </Button>
                )}
                <Button asChild variant="secondary">
                  <Link
                    href={workspaceUrl("bio", card.slug)}
                    prefetch={false}
                    aria-label={`Chỉnh sửa ${card.title}`}
                    onNavigate={(event) => {
                      if (card.slug === current.slug) {
                        event.preventDefault();
                        navigateWorkspace("bio", card.slug);
                      } else if (!confirmLeaving()) {
                        event.preventDefault();
                      }
                    }}
                  >
                    Chỉnh sửa
                  </Link>
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {otherPages === null && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tải các trang khác…
        </p>
      )}
      {otherPages === "failed" && (
        <p role="status" className="text-sm text-muted-foreground">
          Chưa tải được các trang khác. Mở Xem tất cả để kiểm tra danh sách.
        </p>
      )}
    </section>
  );
}

function CardImage({
  card,
  landingUrl,
}: {
  card: WorkspaceCard;
  landingUrl: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = card.image ? new URL(card.image, landingUrl).href : null;
  return (
    <div
      aria-hidden="true"
      className="relative grid aspect-[3/2] place-items-center overflow-hidden rounded-lg bg-olive/35"
    >
      {src && src !== failed ? (
        /* eslint-disable-next-line @next/next/no-img-element -- The page owner selects the cover URL. */
        <img
          className="absolute inset-0 size-full object-cover"
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
        />
      ) : (
        <span className="grid size-16 place-items-center rounded-full bg-card/80 text-xl font-semibold text-foreground">
          {initials(card.title)}
        </span>
      )}
    </div>
  );
}
