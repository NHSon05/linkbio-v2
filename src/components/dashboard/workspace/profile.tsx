"use client";

import { useState } from "react";
import { ChevronDown, Pencil, UserRound } from "lucide-react";
import type { Element } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { SocialIcon } from "@/lib/renderer/social-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ImageField } from "./image-field";
import { InlineEdit } from "./inline-edit";
import type { UpdateDraft } from "./products";
import { networks, SocialLinks } from "./social-links";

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
 * The fixed profile header of the bio editor (Linktree-style): avatar, name and short description edited in place,
 * the social icons with a pencil that opens the social links editor, and a switch for the page's leading
 * `social-links` element when it has one. Avatar, cover and the desktop intro sit under "Thêm tùy chọn".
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
  return (
    <section
      aria-label="Hồ sơ"
      onFocus={onFocus}
      className="grid gap-3 rounded-2xl bg-card p-4 shadow-soft"
    >
      <div className="flex items-start gap-4">
        <button
          type="button"
          aria-label="Sửa ảnh đại diện"
          aria-expanded={more}
          aria-controls="profile-more"
          onClick={() => setMore(true)}
          className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-20"
        >
          {avatar ? (
            /* eslint-disable-next-line @next/next/no-img-element -- user images come from many hosts. */
            <img alt="" src={avatar} className="size-full object-cover" />
          ) : (
            <UserRound className="size-8" />
          )}
        </button>
        <div className="grid min-w-0 flex-1 gap-1">
          <InlineEdit
            id="profile-title"
            label="Tên"
            value={profile.title}
            placeholder="Thêm tên"
            className="text-lg font-semibold tracking-tight"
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
            <ul
              aria-label="Mạng xã hội"
              className="flex flex-wrap items-center gap-1.5"
            >
              {profile.socials.map((s, i) => (
                <li
                  key={i}
                  title={
                    Object.hasOwn(networks, s.type) ? networks[s.type] : s.type
                  }
                >
                  <SocialIcon type={s.type} className="size-5" />
                </li>
              ))}
            </ul>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Sửa mạng xã hội"
                >
                  <Pencil />
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Mạng xã hội</DialogTitle>
                  <DialogDescription>
                    Các liên kết xuất hiện dưới tên của bạn trên trang bio.
                  </DialogDescription>
                </DialogHeader>
                <SocialLinks site={draft} update={update} locked={locked} />
              </DialogContent>
            </Dialog>
            {social && (
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                Hiện biểu tượng
                <Switch
                  checked={social.visible}
                  onCheckedChange={onToggleSocial}
                  aria-label="Hiện/Ẩn Mạng xã hội"
                />
              </label>
            )}
          </div>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="justify-self-start text-muted-foreground"
        aria-expanded={more}
        aria-controls="profile-more"
        onClick={() => setMore(!more)}
      >
        <ChevronDown className={more ? "rotate-180" : undefined} />
        Thêm tùy chọn
      </Button>
      {more && (
        <div
          id="profile-more"
          className="grid gap-3 border-t pt-3 sm:grid-cols-2"
        >
          <ImageField
            id="profile-avatar"
            label="Ảnh đại diện"
            value={profile.avatar ?? ""}
            onChange={(url) =>
              update((d) => {
                d.profile.avatar = url || undefined;
              })
            }
          />
          <ImageField
            id="profile-cover"
            label="Ảnh bìa"
            value={profile.cover ?? ""}
            onChange={(url) =>
              update((d) => {
                d.profile.cover = url || undefined;
              })
            }
          />
          <div className="grid gap-1.5 sm:col-span-2">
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
