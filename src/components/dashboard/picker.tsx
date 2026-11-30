"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import type { AnyLinktree, MySocialPage } from "@/lib/pages";
import { Panel, StatusPill } from "@/components/dashboard/panel";
import { Segmented } from "@/components/dashboard/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { workspaceUrl } from "./workspace/navigation";

const normalize = (s: string) => s.toLocaleLowerCase("vi").normalize("NFD").replace(/[̀-ͯ]/g, "").replaceAll("đ", "d");

const date = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const pageStatus = (isLive: boolean | null) => (
  <StatusPill dirty={!isLive}>{isLive ? "Đã xuất bản" : "Bản nháp"}</StatusPill>
);

export type LinktreeFilter = "any" | "with" | "without";

/** V2-24c: the "Tất cả Linktree" rows matching a search term (already normalized) and the Linktree filter. */
export function filterAllRows(rows: AnyLinktree[], term: string, filter: LinktreeFilter) {
  return rows.filter(
    (row) =>
      (filter === "any" || (filter === "with") === Boolean(row.page_id)) &&
      normalize(
        [row.fullname, row.platform_type, row.slug, ...row.holders.map((h) => h.fullname)].filter(Boolean).join(" "),
      ).includes(term),
  );
}

/**
 * V2-24c: the dashboard home. Holders pick one of the social pages they hold: its Linktree opens in the editor,
 * a page without one opens the create form. Elevated users (admin, automation) also get "Tất cả Linktree", every
 * social page from linktree_all_linktrees() (filled only for them), with or without a Linktree. Lists only; every
 * action, including creating a Linktree for a hidden social page, is checked by the server and the database.
 */
export function SocialPagePicker({ mine, all }: { mine: MySocialPage[]; all: AnyLinktree[] }) {
  const [tab, setTab] = useState<"mine" | "all">(mine.length || !all.length ? "mine" : "all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LinktreeFilter>("any");
  const term = normalize(query.trim());
  const match = (...parts: (string | null | undefined)[]) => normalize(parts.filter(Boolean).join(" ")).includes(term);
  const mineRows = mine.filter((row) => match(row.fullname, row.platform_type, row.slug));
  const allRows = filterAllRows(all, term, filter);

  return (
    <div className="grid max-w-5xl gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="workspace-title">Chọn trang</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Mỗi trang mạng xã hội có một Linktree riêng tại địa chỉ /{"{slug}"}.
          </p>
        </div>
        {all.length > 0 && (
          <Segmented
            aria-label="Danh sách"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "mine", label: "Trang của tôi" },
              { value: "all", label: "Tất cả Linktree" },
            ]}
          />
        )}
      </div>
      {(mine.length > 5 || all.length > 5 || tab === "all") && (
        <div className="flex flex-wrap items-center gap-3">
          {(mine.length > 5 || all.length > 5) && (
            <Input
              type="search"
              aria-label="Lọc theo tên, nền tảng hoặc slug"
              placeholder="Lọc theo tên, nền tảng hoặc slug…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="max-w-sm"
            />
          )}
          {tab === "all" && (
            <Segmented
              aria-label="Lọc theo Linktree"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: "any", label: "Tất cả" },
                { value: "with", label: "Có Linktree" },
                { value: "without", label: "Chưa có" },
              ]}
            />
          )}
        </div>
      )}
      {tab === "mine" ? (
        mine.length === 0 ? (
          <Panel
            title="Bạn chưa được giao trang mạng xã hội nào"
            hint="Khi quản trị viên giao cho bạn một trang mạng xã hội đang hoạt động, trang đó sẽ hiện ở đây."
          />
        ) : (
          <ul className="grid gap-2.5" aria-label="Trang mạng xã hội của bạn">
            {mineRows.map((row) => (
              <li
                key={row.social_page_id}
                className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{row.fullname || "Trang chưa đặt tên"}</span>
                    {row.platform_type && <Badge variant="secondary">{row.platform_type}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.page_id ? "/" + row.slug : "Chưa có Linktree"}
                  </p>
                </div>
                {row.page_id && pageStatus(row.is_live)}
                {row.page_id ? (
                  <Button asChild variant="secondary">
                    <Link href={workspaceUrl("home", row.page_id)} prefetch={false}>
                      Mở trình chỉnh sửa
                      <ArrowRight />
                    </Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href={"/?" + new URLSearchParams({ social: row.social_page_id })} prefetch={false}>
                      <Plus />
                      Tạo Linktree
                    </Link>
                  </Button>
                )}
              </li>
            ))}
            {!mineRows.length && <li className="p-3 text-sm">Không tìm thấy trang phù hợp.</li>}
          </ul>
        )
      ) : (
        <ul className="grid gap-2.5" aria-label="Tất cả Linktree">
          {allRows.map((row) => (
            <li
              key={row.social_page_id}
              className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{row.fullname || "Trang chưa đặt tên"}</span>
                  {row.platform_type && <Badge variant="secondary">{row.platform_type}</Badge>}
                  {row.social_page_status !== "active" && (
                    <Badge
                      variant="destructive"
                      title={
                        row.page_id
                          ? "Trang mạng xã hội không hoạt động: Linktree trả về 404"
                          : "Trang mạng xã hội không hoạt động"
                      }
                    >
                      Đang ẩn
                    </Badge>
                  )}
                </div>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {row.page_id ? "/" + row.slug : "Chưa có Linktree"} · Người giữ:{" "}
                  {row.holders.length ? row.holders.map((h) => h.fullname || "Chưa đặt tên").join(", ") : "không có"}
                  {row.updated_at && " · Cập nhật " + date.format(new Date(row.updated_at))}
                </p>
              </div>
              {row.page_id && pageStatus(row.is_live)}
              {row.page_id ? (
                <Button asChild variant="secondary">
                  <Link href={workspaceUrl("home", row.page_id)} prefetch={false}>
                    Mở trình chỉnh sửa
                    <ArrowRight />
                  </Link>
                </Button>
              ) : (
                <Button asChild>
                  <Link href={"/?" + new URLSearchParams({ social: row.social_page_id })} prefetch={false}>
                    <Plus />
                    Tạo Linktree
                  </Link>
                </Button>
              )}
            </li>
          ))}
          {!allRows.length && <li className="p-3 text-sm">Không tìm thấy trang phù hợp.</li>}
        </ul>
      )}
    </div>
  );
}
