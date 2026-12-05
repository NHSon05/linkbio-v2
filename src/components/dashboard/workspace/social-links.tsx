"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { addElement } from "@/lib/elements/list";
import {
  PLATFORMS,
  platformOf,
  socialInput,
  socialUrl,
  type Platform,
} from "@/lib/elements/socials";
import { SocialIcon } from "@/lib/renderer/social-icons";
import type { PageView } from "@/lib/schemas/to-v2";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { UpdateDraft } from "./products";

const MAX_SOCIALS = 20;

/** Dialog step: the platform list, or the form for one platform (`index` = the stored entry being edited). */
type Step =
  { step: "list" } | { step: "form"; platform: Platform; index?: number };

/**
 * Linktree-style social quick-add: Facebook, Instagram and TikTok (a "+" badge until added), every other platform
 * once it has a link, and a "+" that lists them all. Clicking an icon opens the platform's form: a username, phone or address, not a URL. The app
 * builds the URL (socials.ts). Socials stay in `profile.socials`.
 */
/** Always in the row; any other platform appears once it has a link, and "+" lists every platform. */
const PINNED = new Set(["facebook", "instagram", "tiktok"]);

export function SocialQuickAdd({
  draft,
  update,
  locked,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
}) {
  const socials = draft.profile.socials;
  const [open, setOpen] = useState<Step | null>(null);
  const indexOf = (type: string) => socials.findIndex((s) => s.type === type);
  const known = new Set(PLATFORMS.map((p) => p.type));
  // Stored entries of types the row doesn't list (older pages): shown after it, to edit or remove.
  const others = socials
    .map((s, index) => ({ ...s, index }))
    .filter((s) => !known.has(s.type));
  const formFor = (platform: Platform): Step => {
    const i = indexOf(platform.type);
    return { step: "form", platform, index: i < 0 ? undefined : i };
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <ul
        aria-label="Mạng xã hội"
        className="flex flex-wrap items-center gap-1"
      >
        {PLATFORMS.map((p) => {
          const added = indexOf(p.type) >= 0;
          if (!added && !PINNED.has(p.type)) return null;
          return (
            <li key={p.type}>
              <IconButton
                type={p.type}
                added={added}
                label={`${added ? "Sửa" : "Thêm"} ${p.name}`}
                disabled={locked}
                onClick={() => setOpen(formFor(p))}
              />
            </li>
          );
        })}
        {others.map((s) => (
          <li key={s.index}>
            <IconButton
              type={s.type}
              added
              label={`Sửa ${s.type}`}
              disabled={locked}
              onClick={() =>
                setOpen({
                  step: "form",
                  platform: platformOf(s.type),
                  index: s.index,
                })
              }
            />
          </li>
        ))}
      </ul>
      <Button
        variant="secondary"
        size="icon-sm"
        aria-label="Thêm biểu tượng mạng xã hội"
        disabled={locked}
        onClick={() => setOpen({ step: "list" })}
      >
        <Plus />
      </Button>
      <Dialog open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          {open?.step === "form" ? (
            <SocialForm
              key={open.platform.type + (open.index ?? "")}
              platform={open.platform}
              current={
                open.index === undefined ? undefined : socials[open.index]?.url
              }
              full={socials.length >= MAX_SOCIALS}
              onBack={() => setOpen({ step: "list" })}
              onSave={(url) => {
                const { index, platform } = open;
                update((d) => {
                  if (index === undefined) {
                    d.profile.socials.push({ type: platform.type, url });
                    // A page without the social-links element would not show the icon: add it after the profile.
                    if (!d.elements.some((e) => e.type === "social-links")) {
                      const at = d.elements.findIndex(
                        (e) => e.type === "profile",
                      );
                      d.elements = addElement(
                        d.elements,
                        "social-links",
                        at + 1,
                      ).list;
                    }
                  } else d.profile.socials[index].url = url;
                });
                setOpen(null);
              }}
              onRemove={
                open.index === undefined
                  ? undefined
                  : () => {
                      const { index } = open;
                      update((d) => {
                        d.profile.socials.splice(index!, 1);
                      });
                      setOpen(null);
                    }
              }
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Mạng xã hội</DialogTitle>
              </DialogHeader>
              <DialogBody>
                <ul className="grid gap-1">
                  {PLATFORMS.map((p) => {
                    const added = indexOf(p.type) >= 0;
                    return (
                      <li key={p.type}>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setOpen(formFor(p))}
                          className="h-auto w-full justify-start gap-3 rounded-lg p-2.5 text-left font-normal"
                        >
                          <SocialIcon type={p.type} className="size-5" />
                          <span className="text-sm font-medium">{p.name}</span>
                          <span className="ml-auto text-xs text-muted-foreground">
                            {added ? "Đã thêm" : ""}
                          </span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </DialogBody>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function IconButton({
  type,
  added,
  label,
  disabled,
  onClick,
}: {
  type: string;
  added: boolean;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      data-added={added || undefined}
      className={cn(
        "relative size-8",
        added ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <SocialIcon type={type} className="size-5" />
      {!added && (
        <span
          aria-hidden
          className="absolute top-0.5 right-0.5 grid size-3 place-items-center rounded-full bg-card text-foreground shadow-soft"
        >
          <Plus className="size-2.5" strokeWidth={3} />
        </span>
      )}
    </Button>
  );
}

/** Step 2: one input for the platform's handle, phone, address or link; Add stays disabled until it is valid. */
function SocialForm({
  platform: p,
  current,
  full,
  onBack,
  onSave,
  onRemove,
}: {
  platform: Platform;
  current?: string;
  full: boolean;
  onBack: () => void;
  onSave: (url: string) => void;
  onRemove?: () => void;
}) {
  const [value, setValue] = useState(current ? socialInput(p, current) : "");
  const result = socialUrl(p, value);
  const error = "error" in result ? result.error : "";
  const editing = current !== undefined;
  const blocked = !editing && full;
  const id = `social-${p.type}`;
  function submit(e: FormEvent) {
    e.preventDefault();
    if ("url" in result && !blocked) onSave(result.url);
  }
  return (
    <DialogForm onSubmit={submit}>
      <DialogHeader>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Quay lại danh sách"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <DialogTitle>
          {editing ? "Sửa" : "Thêm"} biểu tượng {p.name}
        </DialogTitle>
      </DialogHeader>
      <DialogBody>
        <DialogDescription className="sr-only">{p.example}</DialogDescription>
        <div className="grid gap-1.5">
          <Input
            id={id}
            autoFocus
            aria-label={p.label.replace(/\*$/, "")}
            placeholder={p.label}
            autoComplete="off"
            inputMode={
              p.kind === "phone"
                ? "tel"
                : p.kind === "email"
                  ? "email"
                  : undefined
            }
            value={value}
            aria-invalid={!!error || undefined}
            aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
            onChange={(e) => setValue(e.target.value)}
            className="h-11"
          />
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {p.example}
          </p>
          {error && (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {error}
            </p>
          )}
          {blocked && (
            <p className="text-xs text-destructive">
              Tối đa {MAX_SOCIALS} biểu tượng mạng xã hội.
            </p>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        {onRemove && (
          <Button type="button" variant="destructive" onClick={onRemove}>
            Xóa
          </Button>
        )}
        <Button type="submit" disabled={!("url" in result) || blocked}>
          {editing ? "Lưu" : "Thêm"}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
