"use client";

import { useState } from "react";
import { Camera, ChevronDown, LoaderCircle, UserRound } from "lucide-react";
import type { Element } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useImageUpload } from "./image-field";
import { InlineEdit } from "./inline-edit";
import type { UpdateDraft } from "./products";
import { SocialQuickAdd } from "./social-links";

/** An http(s) image URL safe for <img src>, else undefined. */
function imageSrc(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The fixed profile header of the Content page (Linktree-style): avatar, name and short description edited in place,
 * a Facebook-style cover with the avatar overlapping it, the social quick-add icons (social-links.tsx), and a switch for the page's leading
 * `social-links` element when it has one. Avatar and cover upload in place; the desktop intro sits under "Thêm tùy chọn".
 */
export function ProfileHeader({
  draft,
  update,
  locked,
  social,
  onToggleSocial,
  onFocus,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
  /** The leading social-links element, whose visibility the header's switch controls. */
  social?: Element;
  onToggleSocial: () => void;
  onFocus: () => void;
}) {
  const [more, setMore] = useState(false);
  const { profile } = draft;
  const avatar = imageSrc(profile.avatar);
  const setAvatar = (url: string) =>
    update((d) => {
      d.profile.avatar = url || undefined;
    });
  const upload = useImageUpload(setAvatar, "Ảnh đại diện");
  const cover = imageSrc(profile.cover);
  const setCover = (url: string) =>
    update((d) => {
      d.profile.cover = url || undefined;
    });
  const coverUpload = useImageUpload(setCover, "Ảnh bìa");
  return (
    <section
      aria-label="Hồ sơ"
      onFocus={onFocus}
      className="grid gap-3 overflow-hidden rounded-lg bg-card pb-4 shadow-soft"
    >
      {/* Facebook-style cover: the avatar below overlaps its bottom-left edge. */}
      <div
        data-testid="profile-cover"
        className="relative h-28 bg-linear-to-br from-muted to-muted/40 sm:h-36"
      >
        {cover && (
          /* eslint-disable-next-line @next/next/no-img-element -- user images come from many hosts. */
          <img alt="" src={cover} className="size-full object-cover" />
        )}
        {coverUpload.canUpload && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={coverUpload.uploading}
            onClick={() => coverUpload.file.current?.click()}
            className="absolute right-3 bottom-3 bg-background/85 shadow-soft backdrop-blur-sm hover:bg-background"
          >
            {coverUpload.uploading ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Camera />
            )}
            {coverUpload.uploading
              ? "Đang tải…"
              : cover
                ? "Đổi ảnh bìa"
                : "Thêm ảnh bìa"}
          </Button>
        )}
        {coverUpload.picker}
      </div>
      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-start sm:gap-4">
        <button
          type="button"
          aria-label="Tải ảnh đại diện"
          // Viewers can't upload: the avatar is just a picture for them.
          disabled={!upload.canUpload || upload.uploading}
          onClick={() => upload.file.current?.click()}
          className="group relative -mt-14 grid size-24 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground ring-4 ring-card outline-none focus-visible:ring-ring/50 sm:-mt-20 sm:size-32"
        >
          {avatar ? (
            /* eslint-disable-next-line @next/next/no-img-element -- user images come from many hosts. */
            <img alt="" src={avatar} className="size-full object-cover" />
          ) : (
            <UserRound className="size-10 sm:size-12" />
          )}
          {upload.canUpload && (
            <span
              aria-hidden
              data-visible={upload.uploading || undefined}
              className="absolute inset-0 grid place-content-center justify-items-center gap-0.5 bg-black/55 text-2xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 data-visible:opacity-100"
            >
              {upload.uploading ? (
                <LoaderCircle className="size-5 animate-spin" />
              ) : (
                <Camera className="size-5" />
              )}
              {upload.uploading ? "Đang tải…" : "Tải ảnh"}
            </span>
          )}
        </button>
        {upload.picker}
        <div className="grid min-w-0 flex-1 gap-2 sm:pt-2">
          <InlineEdit
            id="profile-title"
            label="Tên"
            value={profile.title}
            placeholder="Thêm tên"
            className="text-2xl font-semibold tracking-tight"
            onCommit={(value) =>
              update((d) => {
                d.profile.title = value;
              })
            }
          />
          <InlineEdit
            id="profile-subtitle"
            label="Mô tả ngắn"
            value={profile.subtitle ?? ""}
            placeholder="Thêm mô tả ngắn"
            className="text-sm text-muted-foreground"
            onCommit={(value) =>
              update((d) => {
                d.profile.subtitle = value;
              })
            }
          />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <SocialQuickAdd draft={draft} update={update} locked={locked} />
            {social && (
              <Switch
                className="ml-auto"
                checked={social.visible}
                onCheckedChange={onToggleSocial}
                aria-label="Hiện/Ẩn Mạng xã hội"
              />
            )}
          </div>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mx-4 justify-self-start text-muted-foreground"
        aria-expanded={more}
        aria-controls="profile-more"
        onClick={() => setMore(!more)}
      >
        <ChevronDown className={more ? "rotate-180" : undefined} />
        Thêm tùy chọn
      </Button>
      {more && (
        <div id="profile-more" className="mx-4 grid gap-3 border-t pt-3">
          <div className="grid gap-1.5">
            <Label htmlFor="profile-about">
              Giới thiệu (chỉ hiện trên desktop)
            </Label>
            <Textarea
              id="profile-about"
              rows={2}
              value={profile.about ?? ""}
              onChange={(e) =>
                update((d) => {
                  d.profile.about = e.target.value;
                })
              }
            />
          </div>
        </div>
      )}
    </section>
  );
}
