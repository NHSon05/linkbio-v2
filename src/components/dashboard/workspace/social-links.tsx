"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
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
  DialogTrigger,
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
                  if (index === undefined) writeSocial(d, platform.type, url);
                  else d.profile.socials[index].url = url;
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

/**
 * Sets the draft's link for `type` (the first entry of that type): `null` removes it; a new one is appended, and a
 * page without the social-links element gets one after the profile, else the icon would not show.
 */
export function writeSocial(d: PageView, type: string, url: string | null) {
  const i = d.profile.socials.findIndex((s) => s.type === type);
  if (url === null) {
    if (i >= 0) d.profile.socials.splice(i, 1);
    return;
  }
  if (i >= 0) {
    d.profile.socials[i].url = url;
    return;
  }
  d.profile.socials.push({ type, url });
  if (!d.elements.some((e) => e.type === "social-links")) {
    const at = d.elements.findIndex((e) => e.type === "profile");
    d.elements = addElement(d.elements, "social-links", at + 1).list;
  }
}

/** What a typed row value means: the normalized link to save, `null` = remove (empty), or an error (save nothing). */
export function parseSocial(
  socials: PageView["profile"]["socials"],
  type: string,
  text: string,
): { url: string | null } | { error: string } {
  if (!text.trim()) return { url: null };
  const result = socialUrl(platformOf(type), text);
  if ("error" in result) return result;
  if (!socials.some((s) => s.type === type) && socials.length >= MAX_SOCIALS)
    return { error: `Tối đa ${MAX_SOCIALS} biểu tượng mạng xã hội.` };
  return result;
}

/** The Header screen's rows: the pinned three, every platform with a link (list order), rows just added, then unknown stored types. */
export function socialRowTypes(
  socials: PageView["profile"]["socials"],
  added: string[] = [],
  /** Rows the user closed with X: hidden unless they have a link (shortcut: kept until reload, not saved). */
  removed: string[] = [],
): string[] {
  const linked = new Set(socials.map((s) => s.type));
  const known = PLATFORMS.map((p) => p.type);
  return [
    ...known.filter(
      (t) =>
        linked.has(t) ||
        added.includes(t) ||
        (PINNED.has(t) && !removed.includes(t)),
    ),
    ...[...linked].filter((t) => !known.includes(t)),
  ];
}

/**
 * Design › Header: one row per social, [icon + name] | input. The input takes a username or a link (socialUrl, like
 * the dialog) and commits on blur or Enter; empty removes the link. "Thêm mạng xã hội" adds a row for another platform.
 */
export function SocialRows({
  draft,
  update,
  locked,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
}) {
  const socials = draft.profile.socials;
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  // The platform just picked: its input gets focus once the dialog has closed.
  const [focus, setFocus] = useState<string | null>(null);
  const rows = socialRowTypes(socials, added, removed);
  const choices = PLATFORMS.filter((p) => !rows.includes(p.type));
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3">
        {rows.map((type) => {
          const saved = socials.find((s) => s.type === type)?.url;
          return (
            <SocialRow
              key={type}
              platform={platformOf(type)}
              saved={saved}
              locked={locked}
              onCommit={(text) => {
                const r = parseSocial(socials, type, text);
                if ("error" in r) return r.error;
                if (r.url !== (saved ?? null))
                  update((d) => writeSocial(d, type, r.url));
                return null;
              }}
              // Every row can go: its link is deleted and the row hidden ("Thêm mạng xã hội" brings it back).
              onRemove={() => {
                setAdded((list) => list.filter((t) => t !== type));
                setRemoved((list) => [...list, type]);
                if (saved !== undefined)
                  update((d) => writeSocial(d, type, null));
              }}
            />
          );
        })}
      </ul>
      {!locked && socials.length < MAX_SOCIALS && choices.length > 0 && (
        <Dialog open={picking} onOpenChange={setPicking}>
          {/* The trigger gets focus back when the dialog closes without a pick. */}
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
            >
              <Plus />
              Thêm mạng xã hội
            </Button>
          </DialogTrigger>
          <DialogContent
            className="sm:max-w-md"
            // Focus goes to the new row's input, not back to the add button.
            onCloseAutoFocus={(e) => {
              if (!focus) return;
              e.preventDefault();
              document.getElementById(`header-social-${focus}`)?.focus();
              setFocus(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>Thêm mạng xã hội</DialogTitle>
              <DialogDescription>
                Chọn nền tảng để thêm một dòng nhập liên kết.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <ul className="grid gap-1">
                {choices.map((p) => (
                  <li key={p.type}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setAdded((list) => [...list, p.type]);
                        setRemoved((list) => list.filter((t) => t !== p.type));
                        setFocus(p.type);
                        setPicking(false);
                      }}
                      className="h-auto w-full justify-start gap-3 rounded-lg p-2.5 text-left font-normal"
                    >
                      <SocialIcon type={p.type} className="size-5" />
                      <span className="text-sm font-medium">{p.name}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function SocialRow({
  platform: p,
  saved,
  locked,
  onCommit,
  onRemove,
}: {
  platform: Platform;
  saved?: string;
  locked: boolean;
  /** Returns an error to show (nothing saved), or null. */
  onCommit: (text: string) => string | null;
  onRemove: () => void;
}) {
  const [text, setText] = useState(saved ?? "");
  const [error, setError] = useState<string | null>(null);
  // The saved link changed elsewhere (undo/redo, the Content tab): show it.
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setText(saved ?? "");
    setError(null);
  }
  const id = `header-social-${p.type}`;
  const commit = () => {
    // Untouched: nothing to save (an older stored link may not pass today's rules).
    if (text === (saved ?? "")) return setError(null);
    const problem = onCommit(text);
    setError(problem || null);
  };
  return (
    <li className="grid gap-1">
      <div className="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-center gap-2">
        <label
          id={`${id}-name`}
          htmlFor={id}
          className="flex min-w-0 items-center gap-2 text-sm font-medium"
        >
          <SocialIcon type={p.type} className="size-5 shrink-0" />
          <span className="truncate">{p.name}</span>
        </label>
        <Input
          id={id}
          aria-label={`${p.name} URL`}
          placeholder={p.example.replace(/^Ví dụ: /, "")}
          autoComplete="off"
          disabled={locked}
          value={text}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
        {!locked ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Xóa ${p.name}`}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRemove}
          >
            <X />
          </Button>
        ) : (
          <span aria-hidden className="size-6" />
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </li>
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
