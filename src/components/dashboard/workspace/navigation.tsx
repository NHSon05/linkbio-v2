"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronsUpDown,
  Globe2,
  Home,
  LayoutTemplate,
  Link2,
  LogOut,
  Search,
  UserRound,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { SiteSummary } from "@/lib/schemas/site";
import { signOut } from "@/app/(auth)/login/actions";
import { cn } from "@/lib/utils";
import { workspaceUrl, type Section } from "@/lib/dashboard-url";

export const sections = [
  { id: "home", title: "Trang chủ", icon: Home, keywords: "home thống kê lượt xem lượt nhấp" },
  {
    id: "bio",
    title: "Nội dung",
    icon: Link2,
    keywords: "link in bio liên kết mạng xã hội hồ sơ bộ sưu tập cửa hàng sản phẩm affiliate",
  },
  { id: "slug", title: "Design", icon: LayoutTemplate, keywords: "design slug template mẫu giao diện thiết kế" },
  { id: "website", title: "Website", icon: Globe2, keywords: "xem trang công khai" },
] as const;
export { workspaceUrl, type Section };

type Props = {
  email: string;
  sites: SiteSummary[];
  slug: string;
  view: Section;
  saving: boolean;
  chooseSite: (slug: string) => boolean;
  /** Top-bar "Tạo trang mới" (admins only); null hides it. */
  createAction?: ReactNode;
  children: ReactNode;
};

export function WorkspaceShell(props: Props) {
  return (
    <TooltipProvider>
      <SidebarProvider className="[--sidebar-width:14.5rem]!">
        <ShellContents {...props} />
      </SidebarProvider>
    </TooltipProvider>
  );
}

function ShellContents({ email, sites, slug, view, saving, chooseSite, createAction, children }: Props) {
  const visible = sections;
  const { setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const showSearch = () => {
    setQuery("");
    setOpen(true);
  };
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        showSearch();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  const normalize = (s: string) =>
    s
      .toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replaceAll("đ", "d");
  const term = normalize(query.trim());
  const matches = visible.filter((section) => normalize(section.title + " " + section.keywords).includes(term));
  const siteMatches = sites.filter((site) => normalize(site.title + " " + site.slug).includes(term));
  const current = sites.find((site) => site.slug === slug);
  return (
    <>
      <Sidebar>
        <SidebarHeader className="px-6 pt-8 pb-9">
          <Link
            href={workspaceUrl("home", slug)}
            prefetch={false}
            onNavigate={(event) => {
              event.preventDefault();
              window.history.pushState(null, "", workspaceUrl("home", slug));
            }}
            className="flex w-fit items-center gap-2.5 text-[26px] leading-none font-bold tracking-[-.065em]"
          >
            <BrandMark />
            linkbio
          </Link>
        </SidebarHeader>
        <SidebarContent className="px-3">
          <nav aria-label="Điều hướng chính">
            <SidebarMenu className="gap-1.5">
              {visible.map(({ id, title, icon: Icon }) => (
                <SidebarMenuItem key={id}>
                  <SidebarMenuButton
                    asChild
                    isActive={view === id || (id === "bio" && view === "products")}
                    className="h-11 gap-3 rounded-md px-4 text-base data-active:bg-olive data-active:text-ink [&_svg]:size-[18px]"
                  >
                    <Link
                      href={workspaceUrl(id, slug)}
                      prefetch={false}
                      onNavigate={(event) => {
                        event.preventDefault();
                        window.history.pushState(null, "", workspaceUrl(id, slug));
                      }}
                      aria-current={view === id || (id === "bio" && view === "products") ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <Icon />
                      {title}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarContent>
        <SidebarFooter className="gap-3 border-t p-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent">
              <UserRound size={16} />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium">Tài khoản của bạn</div>
              <div className="truncate text-xs text-muted-foreground" title={email}>
                {email}
              </div>
            </div>
          </div>
          <form action={signOut}>
            <Button variant="ghost" size="sm" disabled={saving} className="justify-start">
              <LogOut />
              Đăng xuất
            </Button>
          </form>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-16.5 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur md:px-7">
          <SidebarTrigger aria-label="Mở hoặc thu gọn điều hướng" />
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <Button
            variant="ghost"
            onClick={showSearch}
            className="min-w-0 justify-start gap-2 rounded-full bg-muted px-3 text-muted-foreground sm:w-64"
          >
            <Search />
            <span className="sr-only sm:not-sr-only sm:truncate">Tìm kiếm</span>
            <kbd aria-hidden className="ml-auto hidden rounded border px-1.5 py-0.5 font-mono text-2xs sm:block">
              ⌘ K
            </kbd>
          </Button>
          <div className="ml-auto flex min-w-0 items-center gap-2">
          {createAction}
          {current && (
            <Select value={slug} disabled={saving} onValueChange={chooseSite}>
              <SelectTrigger
                aria-label="Chọn slug"
                className="h-11! max-w-48 gap-2 rounded-full bg-muted px-4 sm:max-w-64"
              >
                <span className="size-2 shrink-0 rounded-full bg-brand" />
                <span className="truncate">/{slug}</span>
              </SelectTrigger>
              {/* Popper, not item-aligned: the trigger sits at the right edge, and item-aligned pushed the list over the logo. */}
              <SelectContent position="popper" align="end" className="w-72 max-w-[calc(100vw-2rem)] rounded-lg p-1.5">
                <SelectGroup>
                  <SelectLabel className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                    Trang của bạn
                  </SelectLabel>
                  {sites.map((site) => (
                    <SelectItem
                      key={site.slug}
                      value={site.slug}
                      className="gap-3 rounded-lg py-2 pr-9 pl-2 data-[state=checked]:bg-muted/60"
                    >
                      <span
                        aria-hidden
                        className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-sm font-semibold text-accent-foreground"
                      >
                        {(site.title.trim() || site.slug).charAt(0).toUpperCase()}
                      </span>
                      <span className="grid min-w-0 text-left">
                        <span className="truncate text-sm font-medium">{site.title || site.slug}</span>
                        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          <span
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              site.publishedSlug ? "bg-brand" : "bg-muted-foreground/40",
                            )}
                          />
                          /{site.slug} · {site.publishedSlug ? "Đã xuất bản" : "Bản nháp"}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1560px] px-4 py-7 sm:px-7 lg:px-9 lg:py-9">{children}</div>
      </SidebarInset>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tìm kiếm</DialogTitle>
            <DialogDescription>Tìm một mục trong dashboard hoặc trang bio của bạn.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Từ khóa"
            placeholder="Nhập tên trang, slug hoặc chức năng…"
          />
          <div className="max-h-[50vh] overflow-y-auto">
            {matches.map(({ id, title, icon: Icon }) => (
              <Button key={id} variant="ghost" asChild className="w-full justify-start">
                <Link
                  href={workspaceUrl(id, slug)}
                  prefetch={false}
                  onNavigate={(event) => {
                    event.preventDefault();
                    window.history.pushState(null, "", workspaceUrl(id, slug));
                  }}
                  onClick={() => setOpen(false)}
                >
                  <Icon />
                  {title}
                  <ArrowUpRight className="ml-auto" />
                </Link>
              </Button>
            ))}
            {!!siteMatches.length && (
              <h3 className="my-2 border-t px-2 pt-3 text-xs text-muted-foreground">Trang bio</h3>
            )}
            {siteMatches.map((site) => (
              <Button
                key={site.slug}
                disabled={saving}
                variant="ghost"
                className="flex w-full justify-start"
                onClick={() => {
                  if (chooseSite(site.slug)) setOpen(false);
                }}
              >
                <ChevronsUpDown />
                <span className="truncate">
                  {site.title} · /{site.slug}
                </span>
              </Button>
            ))}
            {!matches.length && !siteMatches.length && <p className="p-3 text-sm text-muted-foreground">Không tìm thấy kết quả.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
