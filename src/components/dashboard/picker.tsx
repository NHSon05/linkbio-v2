"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import type {
  AnyLinktree,
  Holder,
  LinktreePreset,
  MySocialPage,
} from "@/lib/pages";
import { Panel, StatusPill } from "@/components/dashboard/panel";
import { Segmented } from "@/components/dashboard/segmented";
import { Badge } from "@/components/ui/badge";
import { DashboardAvatar } from "@/components/dashboard/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  normalizeNiche,
  resolveNiche,
  type NicheFields,
  type NicheStyle,
} from "@/lib/niche";
import { cn } from "@/lib/utils";
import { workspaceUrl } from "@/lib/dashboard-url";
import { isValidGlobalSlug, suggestSlug } from "@/lib/slug";
import { CreatePageDialog } from "@/components/dashboard/workspace/create-page";

const normalize = (s: string) =>
  s
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replaceAll("đ", "d");

const date = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const pageStatus = (isLive: boolean | null) => (
  <StatusPill dirty={!isLive}>{isLive ? "Đã xuất bản" : "Bản nháp"}</StatusPill>
);

export type LinktreeFilter = "any" | "with" | "without";
/** Social page status filter: Eosoft social_pages.status 'active', anything else (incl. null), or both. */
export type StatusFilter = "active" | "inactive" | "any";

const STATUS_LABELS: Record<StatusFilter, string> = {
  active: "Đang hoạt động",
  inactive: "Không hoạt động",
  any: "Tất cả trạng thái",
};

const matchesStatus = (
  row: { social_page_status: string | null },
  status: StatusFilter,
) =>
  status === "any" ||
  (row.social_page_status === "active") === (status === "active");

/** Select value for "every platform" / "every user"; not a platform_type nor a user id (those are uuids). */
export const ALL = "__all__";
/** Holder select value for social pages nobody holds. */
export const NO_HOLDER = "__none__";
/** The platform the picker opens on. */
export const DEFAULT_PLATFORM = "facebook";
export const PAGE_SIZE = 20;

const PLATFORM_LABELS: Record<string, string> = {
  facebook: "Facebook",
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  threads: "Threads",
  x: "X",
  twitter: "X (Twitter)",
  zalo: "Zalo",
  shopee: "Shopee",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
  telegram: "Telegram",
};

const platformKey = (platform: string | null | undefined) =>
  (platform ?? "").trim().toLowerCase();

/** Display name of a platform_type: known platforms get their brand spelling, anything else is shown as-is. */
export const platformLabel = (platform: string) =>
  PLATFORM_LABELS[platformKey(platform)] ?? platform;

/**
 * The platform filter's options: the distinct platform_type values of the rows (case-insensitive), always with
 * the default platform so it stays selectable when no row has it. Sorted by label.
 */
export function platformOptions(rows: { platform_type: string | null }[]) {
  const options = new Map<string, string>([
    [DEFAULT_PLATFORM, platformLabel(DEFAULT_PLATFORM)],
  ]);
  for (const row of rows) {
    const key = platformKey(row.platform_type);
    if (key && !options.has(key))
      options.set(key, platformLabel(row.platform_type!.trim()));
  }
  return [...options]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "vi"));
}

const matchesPlatform = (
  row: { platform_type: string | null },
  platform: string,
) => platform === ALL || platformKey(row.platform_type) === platform;

/** The distinct holders of the rows, sorted by name (Vietnamese collation); unnamed holders last. */
export function holderOptions(rows: AnyLinktree[]): Holder[] {
  const byId = new Map<string, Holder>();
  // Only active users are offered, once the database says who is active; an older RPC without `active` lists all.
  const knowsActive = rows.some((row) =>
    row.holders.some((h) => h.active !== undefined),
  );
  for (const row of rows)
    for (const h of row.holders)
      if ((!knowsActive || h.active === true) && !byId.has(h.user_id))
        byId.set(h.user_id, h);
  return [...byId.values()].sort(
    (a, b) =>
      Number(!a.fullname) - Number(!b.fullname) ||
      (a.fullname ?? "").localeCompare(b.fullname ?? "", "vi", {
        sensitivity: "base",
      }) ||
      a.user_id.localeCompare(b.user_id),
  );
}

/** The niche filter's options: the distinct niches of the rows with their badge style, sorted by label. */
export function nicheOptions(rows: Partial<NicheFields>[]): NicheStyle[] {
  const byValue = new Map<string, NicheStyle>();
  for (const row of rows) {
    const style = resolveNiche(row);
    if (!byValue.has(style.value)) byValue.set(style.value, style);
  }
  return [...byValue.values()].sort(
    (a, b) =>
      a.label.localeCompare(b.label, "vi", { sensitivity: "base" }) ||
      a.value.localeCompare(b.value),
  );
}

const matchesNiche = (row: Partial<NicheFields>, niche: string) =>
  niche === ALL || normalizeNiche(row.niche) === niche;

/** Small niche tag (icon + label), colored like EOS-SOFT's niche badges. */
export function NicheTag({ row }: { row: Partial<NicheFields> }) {
  const { label, className, icon: Icon } = resolveNiche(row);
  return (
    <span
      title={"Niche: " + label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] leading-none font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3" />
      {label}
    </span>
  );
}

export type MineFilters = {
  /** ALL or a lower-cased platform_type. */
  platform?: string;
  /** ALL or a niche value. */
  niche?: string;
};

export type AllFilters = MineFilters & {
  linktree?: LinktreeFilter;
  /** ALL, NO_HOLDER or a holder's user_id. */
  holder?: string;
  /** The social page's status; every status by default. */
  status?: StatusFilter;
};

/** V2-24c: the "Tất cả Linktree" rows matching a search term (already normalized) and the filters. */
export function filterAllRows(
  rows: AnyLinktree[],
  term: string,
  {
    linktree = "any",
    holder = ALL,
    platform = ALL,
    niche = ALL,
    status = "any",
  }: AllFilters = {},
) {
  return rows.filter(
    (row) =>
      (linktree === "any" || (linktree === "with") === Boolean(row.page_id)) &&
      (holder === ALL ||
        (holder === NO_HOLDER
          ? row.holders.length === 0
          : row.holders.some((h) => h.user_id === holder))) &&
      matchesPlatform(row, platform) &&
      matchesNiche(row, niche) &&
      matchesStatus(row, status) &&
      normalize(
        [
          row.fullname,
          row.platform_type,
          row.slug,
          resolveNiche(row).label,
          ...row.holders.map((h) => h.fullname),
        ]
          .filter(Boolean)
          .join(" "),
      ).includes(term),
  );
}

/** The "Trang của tôi" rows matching a search term (already normalized), the platform and the niche filters. */
export function filterMineRows(
  rows: MySocialPage[],
  term: string,
  { platform = ALL, niche = ALL }: MineFilters = {},
) {
  return rows.filter(
    (row) =>
      matchesPlatform(row, platform) &&
      matchesNiche(row, niche) &&
      normalize(
        [row.fullname, row.platform_type, row.slug, resolveNiche(row).label]
          .filter(Boolean)
          .join(" "),
      ).includes(term),
  );
}

/** Client-side pagination: the requested page clamped to 1..pages, and its slice of the rows. */
export function paginate<T>(rows: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return {
    page: current,
    pages,
    total: rows.length,
    items: rows.slice((current - 1) * size, current * size),
  };
}

function Pager({
  label,
  page,
  pages,
  total,
  onPage,
}: {
  label: string;
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (!total) return null;
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"
    >
      <span>{total} kết quả</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPage(page - 1)}
            disabled={page <= 1}
            aria-label="Trang trước"
          >
            <ChevronLeft />
            Trước
          </Button>
          <span aria-live="polite" className="min-w-20 text-center">
            Trang {page} / {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPage(page + 1)}
            disabled={page >= pages}
            aria-label="Trang sau"
          >
            Sau
            <ChevronRight />
          </Button>
        </div>
      )}
    </nav>
  );
}

function EmptyRow({
  platformHint,
  platform,
  statusHint = false,
}: {
  platformHint: boolean;
  platform: string;
  statusHint?: boolean;
}) {
  return (
    <li className="p-3 text-sm">
      {platformHint || statusHint ? (
        <>
          {platformHint
            ? `Không có trang ${platformLabel(platform)} phù hợp.`
            : "Không có trang đang hoạt động phù hợp."}
          {platformHint && (
            <span className="text-muted-foreground">
              {" "}
              Đổi bộ lọc nền tảng (chọn “Tất cả nền tảng” hoặc nền tảng khác) để
              xem các trang còn lại.
            </span>
          )}
          {statusHint && (
            <span className="text-muted-foreground">
              {" "}
              Đổi bộ lọc trạng thái (chọn “Không hoạt động” hoặc “Tất cả trạng
              thái”) để xem các trang không hoạt động.
            </span>
          )}
        </>
      ) : (
        "Không tìm thấy trang phù hợp."
      )}
    </li>
  );
}

/** A published page's public address, in a new tab (drafts have nothing to open). */
const OpenPage = ({
  live,
  slug,
}: {
  live: boolean | null;
  slug: string | null;
}) =>
  live && slug && isValidGlobalSlug(slug) ? (
    <Button asChild variant="default">
      <Link href={"/" + slug} target="_blank" rel="noreferrer" prefetch={false}>
        Mở trang
        <ArrowUpRight />
      </Link>
    </Button>
  ) : null;

const CreateOrOpen = ({
  pageId,
  slug,
  socialPageId,
  onCreate,
}: {
  pageId: string | null;
  slug: string | null;
  socialPageId: string;
  /** Opens the create dialog in place; the link stays as the fallback (new tab, no JS, no presets). */
  onCreate?: () => void;
}) =>
  pageId ? (
    <Button asChild variant="secondary">
      <Link
        href={
          slug && isValidGlobalSlug(slug)
            ? workspaceUrl("home", slug)
            : "/?" + new URLSearchParams({ page: pageId })
        }
        prefetch={false}
      >
        Chỉnh sửa
        <ArrowRight />
      </Link>
    </Button>
  ) : (
    <Button asChild>
      <Link
        href={"/?" + new URLSearchParams({ social: socialPageId })}
        prefetch={false}
        onClick={(event) => {
          const plain =
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey;
          if (!onCreate || !plain) return;
          event.preventDefault();
          onCreate();
        }}
      >
        <Plus />
        Tạo Linktree
      </Link>
    </Button>
  );

/**
 * V2-24c: the dashboard home. Holders pick one of the social pages they hold: its Linktree opens in the editor,
 * a page without one opens the create form. Elevated users (admin, automation) also get "Tất cả Linktree", every
 * social page from linktree_all_linktrees() (filled only for them), with or without a Linktree. Lists only; every
 * action, including creating a Linktree for a hidden social page, is checked by the server and the database.
 */
export function SocialPagePicker({
  mine,
  all,
  initialStatus = "active",
  creating = false,
  presets = [],
}: {
  mine: MySocialPage[];
  all: AnyLinktree[];
  /** Linktree presets for the in-place create dialog; empty falls back to the `/?social=…` page. */
  presets?: LinktreePreset[];
  /** The status filter "Tất cả Linktree" opens on: active social pages by default. */
  initialStatus?: StatusFilter;
  creating?: boolean;
}) {
  const [tab, setTab] = useState<"mine" | "all">(
    all.length && (creating || !mine.length) ? "all" : "mine",
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LinktreeFilter>("any");
  const [holder, setHolder] = useState<string>(ALL);
  const [platform, setPlatform] = useState<string>(
    creating ? ALL : DEFAULT_PLATFORM,
  );
  const [niche, setNiche] = useState<string>(ALL);
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [page, setPage] = useState(1);
  const [createFor, setCreateFor] = useState<{ id: string; name: string }>();
  // Same fallback name as the `/?social=…` page; no presets = keep the link.
  const openCreate = (row: {
    social_page_id: string;
    fullname: string | null;
  }) =>
    presets.length
      ? () =>
          setCreateFor({
            id: row.social_page_id,
            name: row.fullname || "Trang mạng xã hội",
          })
      : undefined;
  // Any change to what is listed starts again at page 1.
  const reset =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const term = normalize(query.trim());
  const mineRows = filterMineRows(mine, term, { platform, niche });
  const allFilters = { linktree: filter, holder, niche, status };
  const allRows = filterAllRows(all, term, { ...allFilters, platform });
  // The platform filter alone hides every match: say so instead of "nothing found".
  const platformHint =
    platform !== ALL &&
    (tab === "mine"
      ? !mineRows.length && filterMineRows(mine, term, { niche }).length > 0
      : !allRows.length && filterAllRows(all, term, allFilters).length > 0);
  // Likewise when the default "active" status hides every match while inactive social pages match the rest.
  const statusHint =
    tab === "all" &&
    status === "active" &&
    !allRows.length &&
    filterAllRows(all, term, { ...allFilters, platform, status: "any" })
      .length > 0;
  const platforms = platformOptions([...mine, ...all]);
  const holders = holderOptions(all);
  const niches = nicheOptions([...mine, ...all]);
  const selectedNiche = niches.find((n) => n.value === niche);
  const holderName = (h: Holder) => h.fullname || "Chưa đặt tên";
  const minePage = paginate(mineRows, page);
  const allPage = paginate(allRows, page);
  const current = tab === "mine" ? minePage : allPage;
  const platformLabelText =
    platform === ALL ? "Tất cả nền tảng" : platformLabel(platform);
  const holderLabel =
    holder === ALL
      ? "Tất cả người dùng"
      : holder === NO_HOLDER
        ? "Chưa có người giữ"
        : holderName(
            holders.find((h) => h.user_id === holder) ?? {
              user_id: holder,
              fullname: null,
              avatar_url: null,
            },
          );

  return (
    <div className="grid grid-cols-1 gap-5">
      {createFor && (
        <CreatePageDialog
          key={createFor.id}
          socialPageId={createFor.id}
          socialPageName={createFor.name}
          suggestedSlug={suggestSlug(createFor.name)}
          presets={presets}
          onClose={() => setCreateFor(undefined)}
        />
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="workspace-title">
          {creating ? "Tạo Linktree" : "Chọn trang"}
        </h1>
        {all.length > 0 && (
          <Segmented
            aria-label="Danh sách"
            value={tab}
            onValueChange={reset(setTab)}
            options={[
              { value: "mine", label: "Trang của tôi" },
              { value: "all", label: "Tất cả Linktree" },
            ]}
          />
        )}
      </div>
      {(mine.length > 0 || all.length > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          {(mine.length > 5 || all.length > 5) && (
            <Input
              type="search"
              aria-label="Lọc theo tên, nền tảng hoặc slug"
              placeholder="Tìm trang…"
              value={query}
              onChange={(e) => reset(setQuery)(e.target.value)}
              className="max-w-sm"
            />
          )}
          <Select value={platform} onValueChange={reset(setPlatform)}>
            <SelectTrigger aria-label="Lọc theo nền tảng" className="min-w-40">
              <SelectValue>{platformLabelText}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tất cả nền tảng</SelectItem>
              {platforms.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={niche} onValueChange={reset(setNiche)}>
            <SelectTrigger aria-label="Lọc theo niche" className="min-w-36">
              <SelectValue>
                {niche === ALL
                  ? "Tất cả niche"
                  : (selectedNiche?.label ?? niche)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tất cả niche</SelectItem>
              {niches.map(({ value, label, icon: Icon }) => (
                <SelectItem key={value} value={value}>
                  <Icon aria-hidden="true" />
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {tab === "all" && (
            <Select value={holder} onValueChange={reset(setHolder)}>
              <SelectTrigger
                aria-label="Lọc theo người giữ"
                className="min-w-44"
              >
                <SelectValue>{holderLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tất cả người dùng</SelectItem>
                <SelectItem value={NO_HOLDER}>Chưa có người giữ</SelectItem>
                {holders.map((h) => (
                  <SelectItem key={h.user_id} value={h.user_id}>
                    <DashboardAvatar name={holderName(h)} url={h.avatar_url} />
                    {holderName(h)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {tab === "all" && !creating && (
            <Select
              value={status}
              onValueChange={(value) => reset(setStatus)(value as StatusFilter)}
            >
              <SelectTrigger
                aria-label="Lọc theo trạng thái trang"
                className="min-w-40"
              >
                <SelectValue>{STATUS_LABELS[status]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {STATUS_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {tab === "all" && !creating && (
            <Segmented
              aria-label="Lọc theo Linktree"
              className="ml-auto"
              value={filter}
              onValueChange={reset(setFilter)}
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
            title={
              creating
                ? "Chưa có trang để tạo Linktree"
                : "Bạn chưa được giao trang mạng xã hội nào"
            }
            hint={
              creating
                ? "Chọn một trang mạng xã hội đang hoạt động và chưa có Linktree trong EOS-SOFT."
                : "Khi quản trị viên giao cho bạn một trang mạng xã hội đang hoạt động, trang đó sẽ hiện ở đây."
            }
          />
        ) : (
          <ul className="grid gap-2.5" aria-label="Trang mạng xã hội của bạn">
            {minePage.items.map((row) => (
              <li
                key={row.social_page_id}
                className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 sm:px-6 sm:py-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">
                      {row.fullname || "Trang chưa đặt tên"}
                    </span>
                    <NicheTag row={row} />
                    {row.platform_type && (
                      <Badge variant="secondary">
                        {platformLabel(row.platform_type)}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.page_id ? "/" + row.slug : "Chưa có Linktree"}
                  </p>
                </div>
                {row.page_id && pageStatus(row.is_live)}
                <CreateOrOpen
                  pageId={row.page_id}
                  slug={row.slug}
                  socialPageId={row.social_page_id}
                  onCreate={openCreate(row)}
                />
                <OpenPage live={row.is_live} slug={row.slug} />
              </li>
            ))}
            {!mineRows.length && (
              <EmptyRow platformHint={platformHint} platform={platform} />
            )}
          </ul>
        )
      ) : (
        <ul className="grid gap-2.5" aria-label="Tất cả Linktree">
          {allPage.items.map((row) => (
            <li
              key={row.social_page_id}
              className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 sm:px-6 sm:py-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">
                    {row.fullname || "Trang chưa đặt tên"}
                  </span>
                  <NicheTag row={row} />
                  {row.platform_type && (
                    <Badge variant="secondary">
                      {platformLabel(row.platform_type)}
                    </Badge>
                  )}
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
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                  <span>
                    {row.page_id ? "/" + row.slug : "Chưa có Linktree"}
                  </span>
                  <span aria-hidden="true">·</span>
                  {row.holders.length ? (
                    row.holders.map((h, i) => (
                      <span
                        key={h.user_id}
                        className={cn(
                          "inline-flex items-center gap-1",
                          h.active === false && "opacity-60",
                        )}
                        title={
                          h.active === false
                            ? "Người dùng không hoạt động"
                            : undefined
                        }
                      >
                        <DashboardAvatar
                          name={holderName(h)}
                          url={h.avatar_url}
                        />
                        {holderName(h)}
                        {i < row.holders.length - 1 && ","}
                      </span>
                    ))
                  ) : (
                    <span>Chưa giao</span>
                  )}
                  {row.updated_at && (
                    <>
                      <span aria-hidden="true">·</span>
                      <time dateTime={row.updated_at} title="Cập nhật">
                        {date.format(new Date(row.updated_at))}
                      </time>
                    </>
                  )}
                </div>
              </div>
              {row.page_id && pageStatus(row.is_live)}
              <CreateOrOpen
                pageId={row.page_id}
                slug={row.slug}
                socialPageId={row.social_page_id}
                onCreate={openCreate(row)}
              />
              <OpenPage live={row.is_live} slug={row.slug} />
            </li>
          ))}
          {!allRows.length && (
            <EmptyRow
              platformHint={platformHint}
              platform={platform}
              statusHint={statusHint}
            />
          )}
        </ul>
      )}
      {(tab === "all" || mine.length > 0) && (
        <Pager
          label={
            tab === "mine"
              ? "Phân trang: Trang của tôi"
              : "Phân trang: Tất cả Linktree"
          }
          page={current.page}
          pages={current.pages}
          total={current.total}
          onPage={setPage}
        />
      )}
    </div>
  );
}
