"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowUpRight, Copy, QrCode, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PageView } from "@/lib/schemas/to-v2";
import { PreviewScreen } from "./preview";

const QRCode = dynamic(
  () => import("qrcode.react").then(({ QRCodeCanvas }) => QRCodeCanvas),
  { ssr: false, loading: () => <p role="status">Đang tạo mã QR…</p> },
);

export function SharePage({
  site,
  landingUrl,
  published,
}: {
  site: PageView;
  landingUrl: string;
  published: boolean;
}) {
  const url = new URL("/" + site.slug, landingUrl);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [qr, setQr] = useState(false);
  const [supportsShare, setSupportsShare] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href);
      toast.success("Đã sao chép liên kết.");
    } catch {
      toast.error("Chọn địa chỉ để sao chép thủ công.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: site.profile.title, url: url.href });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "AbortError")
        toast.error("Chưa chia sẻ được. Bạn có thể sao chép liên kết.");
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setSupportsShare(typeof navigator.share === "function");
        else setQr(false);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          className="max-w-full justify-start gap-2 px-2 pr-3"
          aria-label="Chia sẻ liên kết công khai"
        >
          <BrandMark className="size-7 rounded-full [&_svg]:size-4" />
          <span className="min-w-0 truncate">
            {url.host}
            {url.pathname}
          </span>
          <Share2 aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-[640px]"
        aria-describedby={published ? undefined : "share-page-status"}
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="flex-row items-start justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="grid gap-2 self-center">
            <DialogTitle ref={titleRef} tabIndex={-1} className="text-lg outline-none">
              Chia sẻ Linktree
            </DialogTitle>
            {!published && (
              <DialogDescription id="share-page-status">
                Xuất bản trang để người khác có thể mở liên kết.
              </DialogDescription>
            )}
          </div>
          <DialogClose asChild>
            <Button variant="ghost" size="icon" aria-label="Đóng">
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <div className="grid min-w-0 gap-4 p-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-5 sm:p-5">
            <div className="grid min-w-0 gap-3 self-center sm:col-start-2 sm:row-start-1">
              <div className="grid gap-2">
                <label htmlFor="share-page-url" className="font-medium">
                  Liên kết công khai
                </label>
                <Input id="share-page-url" value={url.href} readOnly />
              </div>
              {published && (
                <div className="grid grid-cols-2 gap-2">
                  <Button className="col-span-2" onClick={copy}>
                    <Copy /> Sao chép link
                  </Button>
                  <Button
                    variant="outline"
                    aria-pressed={qr}
                    aria-controls={qr ? "share-page-qr" : undefined}
                    onClick={() => setQr((visible) => !visible)}
                  >
                    <QrCode /> Mã QR
                  </Button>
                  <Button asChild variant="outline">
                    <a href={url.href} target="_blank" rel="noreferrer">
                      Mở trang <ArrowUpRight />
                    </a>
                  </Button>
                  {supportsShare && (
                    <Button className="col-span-2" variant="ghost" onClick={share}>
                      <Share2 /> Chia sẻ…
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="grid min-w-0 place-items-center rounded-lg bg-olive/25 p-4 sm:col-start-1 sm:row-start-1 sm:min-h-[357px]">
              {qr ? (
                <div
                  id="share-page-qr"
                  className="overflow-hidden rounded-md border bg-white"
                >
                  <QRCode
                    value={url.href}
                    size={144}
                    marginSize={4}
                    title="Mã QR của Linktree"
                  />
                </div>
              ) : (
                <div inert aria-hidden>
                  <PreviewScreen
                    site={site}
                    slug={site.slug}
                    landingUrl={landingUrl}
                    desktop={false}
                    compact
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
