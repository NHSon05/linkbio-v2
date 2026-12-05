"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Globe2,
  Home,
  LayoutList,
  LayoutTemplate,
  Link2,
  LogOut,
  Search,
} from "lucide-react";
import type { DashboardAccount } from "@/lib/auth";
import { DashboardAvatar } from "@/components/dashboard/avatar";
import { BrandMark } from "@/components/brand-mark";
import { PageTransition } from "@/components/page-transition";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { signOut } from "@/app/(auth)/login/actions";
import {
  navigateWorkspace,
  WORKSPACE_NAVIGATION,
  workspaceUrl,
  type Section,
} from "@/lib/dashboard-url";
import { WorkspacePageSwitcher } from "@/components/dashboard/workspace/page-switcher";

export const sections = [
  {
    id: "home",
    title: "Tổng quan",
    icon: Home,
    keywords: "home thống kê lượt xem lượt nhấp",
  },
  {
    id: "bio",
    title: "Nội dung",
    icon: Link2,
    keywords:
      "link in bio liên kết mạng xã hội hồ sơ bộ sưu tập cửa hàng sản phẩm affiliate",
  },
  {
    id: "slug",
    title: "Design",
    icon: LayoutTemplate,
    keywords: "design slug template mẫu giao diện thiết kế",
  },
  {
    id: "website",
    title: "Website",
    icon: Globe2,
    keywords: "xem trang công khai",
  },
] as const;
/** The page open in the editor; absent on the picker and the create form. */
type ShellPage = { slug: string; settings: ReactNode };

type Props = {
  account: DashboardAccount;
  page?: ShellPage;
  view: Section;
  saving: boolean;
  dirty?: boolean;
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

function ShellContents({
  account,
  page,
  view,
  saving,
  dirty = false,
  children,
}: Props) {
  // Without a page only the picker link is shown; the sections belong to one page.
  const visible = page ? sections : [];
  const activeSection = view === "products" ? "bio" : view;
  const slug = page?.slug;
  const content = useRef<HTMLDivElement>(null);
  const previousView = useRef(view);
  // Browser history and browsers without native snapshots can still fade in the new view.
  useLayoutEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (content.current?.style.viewTransitionName) return;
    // Same curve as ::view-transition-new(.linktree-page-fade) in globals.css.
    const animation = content.current?.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      {
        duration: 160,
        easing: "ease-out",
      },
    );
    return () => animation?.cancel();
  }, [view]);
  // Next keeps a page mounted when only its search params change (/ → /?create=1), so it would update
  // without animating; a new key makes it enter like any other page.
  const search = useSearchParams().toString();
  const { setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const showSearch = () => {
    setQuery("");
    setOpen(true);
  };
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      // Chrome's autofill fires keydown events without a key.
      if (e.key?.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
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
  const matches = visible.filter((section) =>
    normalize(section.title + " " + section.keywords).includes(term),
  );
  return (
    <>
      <Sidebar>
        <SidebarHeader className="px-6 pt-8 pb-9">
          <Link
            href="/"
            prefetch={false}
            className="flex w-fit items-center gap-2.5 font-(family-name:--font-family-brand) text-[26px] leading-none font-bold tracking-[-.065em]"
          >
            <BrandMark />
            Linktree
          </Link>
        </SidebarHeader>
        <SidebarContent className="px-3">
          <nav aria-label="Điều hướng chính">
            <SidebarMenu className="gap-1.5">
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={!page}
                  className="h-11 gap-3 rounded-md px-4 text-base data-active:bg-olive data-active:text-ink [&_svg]:size-4.5"
                >
                  <Link
                    href="/"
                    prefetch={false}
                    aria-current={!page ? "page" : undefined}
                    onClick={() => setOpenMobile(false)}
                  >
                    <LayoutList />
                    Chọn trang
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {visible.map(({ id, title, icon: Icon }) => (
                <SidebarMenuItem
                  key={id}
                  className={id === "home" ? "mt-3 border-t pt-4" : ""}
                >
                  <SidebarMenuButton
                    asChild
                    isActive={activeSection === id}
                    className="h-11 gap-3 rounded-md px-4 text-base data-active:bg-olive data-active:text-ink [&_svg]:size-4.5"
                  >
                    <Link
                      href={workspaceUrl(id, slug)}
                      prefetch={false}
                      onNavigate={(event) => {
                        event.preventDefault();
                        navigateWorkspace(id, slug);
                      }}
                      aria-current={activeSection === id ? "page" : undefined}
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
            <DashboardAvatar
              name={account.name}
              url={account.avatarUrl}
              size={36}
            />
            <div className="min-w-0">
              <div className="text-xs font-medium">Tài khoản của bạn</div>
              <div
                className="truncate text-xs text-muted-foreground"
                title={account.email}
              >
                {account.email}
              </div>
            </div>
          </div>
          <form action={signOut}>
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              className="justify-start"
            >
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
            <kbd
              aria-hidden
              className="ml-auto hidden rounded border px-1.5 py-0.5 font-mono text-2xs sm:block"
            >
              ⌘ K
            </kbd>
          </Button>
          {page && (
            <WorkspacePageSwitcher
              slug={page.slug}
              settings={page.settings}
              view={view}
              dirty={dirty}
              saving={saving}
            />
          )}
        </header>
        <PageTransition
          key={search}
          update={{
            [WORKSPACE_NAVIGATION]: "linktree-page-fade",
            default: "none",
          }}
        >
          <div
            ref={content}
            className="w-full px-4 py-7 sm:px-7 lg:px-9 lg:py-9"
          >
            {children}
          </div>
        </PageTransition>
      </SidebarInset>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tìm kiếm</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              Tìm một mục trong trình chỉnh sửa trang.
            </DialogDescription>
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Từ khóa"
              placeholder="Nhập tên chức năng…"
            />
            <div>
              {matches.map(({ id, title, icon: Icon }) => (
                <Button
                  key={id}
                  variant="ghost"
                  asChild
                  className="w-full justify-start"
                >
                  <Link
                    href={workspaceUrl(id, slug)}
                    prefetch={false}
                    onNavigate={(event) => {
                      event.preventDefault();
                      navigateWorkspace(id, slug);
                    }}
                    onClick={() => setOpen(false)}
                  >
                    <Icon />
                    {title}
                    <ArrowUpRight className="ml-auto" />
                  </Link>
                </Button>
              ))}
              <Button variant="ghost" asChild className="w-full justify-start">
                <Link href="/" prefetch={false} onClick={() => setOpen(false)}>
                  <LayoutList />
                  Chọn trang khác
                  <ArrowUpRight className="ml-auto" />
                </Link>
              </Button>
              {!matches.length && !!page && (
                <p className="p-3 text-sm">Không tìm thấy kết quả.</p>
              )}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}
