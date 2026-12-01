"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** An avatar URL safe to put in <img src>: absolute http(s) only, anything else (javascript:, data:, relative) is null. */
export function safeAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** One or two letters for an avatar fallback: the first letters of the first and last words. */
export function initials(name: string | null | undefined) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = (w: string) => Array.from(w)[0] ?? "";
  return (
    first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "")
  ).toLocaleUpperCase("vi");
}

/** An account avatar (external, e.g. Google): initials in a circle when there is no usable URL or it fails to load. */
export function DashboardAvatar({
  name,
  url,
  size = 20,
}: {
  name: string;
  url: string | null;
  size?: 20 | 36;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = safeAvatarUrl(url);
  const dimensions = size === 36 ? "size-9" : "size-5";
  if (!src || failedSrc === src) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
          dimensions,
          size === 36
            ? "bg-accent text-sm text-foreground"
            : "bg-muted text-[9px] text-muted-foreground",
        )}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element -- Ảnh đại diện từ nhà cung cấp đăng nhập (Google). */
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={cn("shrink-0 rounded-full object-cover", dimensions)}
    />
  );
}
