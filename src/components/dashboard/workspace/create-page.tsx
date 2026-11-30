"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { createPage, type CreatePageState } from "@/app/(dashboard)/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { randomSuffix, suggestSlug } from "@/lib/slug";
import { SlugHint, slugBlocked, useSlugCheck } from "./slug-check";
import { TemplatePicker } from "./template-picker";

/** Shared state for both create forms: the slug follows the page name until edited, checked as you type. */
function useCreatePage(suggestedSlug: string, onError?: () => void) {
  const [state, action, pending] = useActionState<CreatePageState, FormData>(
    async (prev, form) => {
      // createPage() redirects on success, so this only runs on an error.
      const next = await createPage(prev, form);
      onError?.();
      return next;
    },
    {},
  );
  const [template, setTemplate] = useState(state.template || "classic");
  const [name, setName] = useState("");
  const [typed, setSlug] = useState(state.slug);
  const [suffix] = useState(randomSuffix);
  const slug =
    typed ?? (name.trim() ? suggestSlug(name, suffix) : suggestedSlug);
  const live = useSlugCheck(slug);
  // After a 409 the database's answer wins until the user changes the slug.
  const check =
    state.suggestion && slug === state.slug
      ? { status: "taken" as const, suggestion: state.suggestion }
      : live;
  const error =
    slug === state.slug && !state.suggestion ? state.error : undefined;
  return {
    action,
    pending,
    template,
    setTemplate,
    name,
    setName,
    slug,
    setSlug,
    check,
    error,
  };
}

/**
 * FE-03/V2-13b: pick a template and slug (checked as you type), then create_page(). The slug follows the
 * page name until the user edits it; with no name it falls back to the account's suggestion.
 */
export function CreatePage({ suggestedSlug }: { suggestedSlug: string }) {
  const {
    action,
    pending,
    template,
    setTemplate,
    name,
    setName,
    slug,
    setSlug,
    check,
    error,
  } = useCreatePage(suggestedSlug);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="template" value={template} />
      <TemplatePicker value={template} onChange={setTemplate} />
      <div className="grid gap-1.5">
        <Label htmlFor="new-page-name">Tên trang</Label>
        <Input
          id="new-page-name"
          aria-describedby="new-page-name-hint"
          placeholder="Tech Review"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <p id="new-page-name-hint" className="text-xs text-muted-foreground">
          Dùng để gợi ý slug. Bạn có thể đặt tiêu đề hiển thị trong trình chỉnh
          sửa trang.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="new-page-slug">Slug</Label>
        <div className="flex gap-2">
          <Input
            id="new-page-slug"
            name="slug"
            placeholder="tech-review"
            autoCapitalize="none"
            spellCheck={false}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            aria-invalid={!!error || slugBlocked(check) || undefined}
            aria-describedby={
              "new-page-slug-status" + (error ? " new-page-error" : "")
            }
            maxLength={30}
            required
          />
          <Button type="submit" disabled={pending || slugBlocked(check)}>
            <Plus />
            {pending ? "Đang tạo…" : "Tạo trang"}
          </Button>
        </div>
        <SlugHint id="new-page-slug-status" check={check} apply={setSlug} />
      </div>
      {error && (
        <Alert id="new-page-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}

/**
 * Top-bar "Tạo trang mới": step 1 names the page and checks the slug, step 2 picks a template and creates it.
 * createPage() then redirects to the new page's Nội dung section; a server error (e.g. slug just taken) returns to step 1.
 */
export function CreatePageDialog({
  suggestedSlug,
  unsaved,
}: {
  suggestedSlug: string;
  /** Some page has unsaved changes, which the reload after creating would drop. */
  unsaved: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const f = useCreatePage(suggestedSlug, () => setStep(1));
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setStep(1);
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg">
          <Plus />
          <span className="sr-only sm:not-sr-only">Tạo trang mới</span>
        </Button>
      </DialogTrigger>
      <DialogContent className={step === 2 ? "sm:max-w-2xl" : undefined}>
        <form action={f.action} className="grid gap-4">
          <input type="hidden" name="template" value={f.template} />
          {/* Kept in the form on step 2 so the submit carries it. */}
          <input type="hidden" name="slug" value={f.slug} />
          <DialogHeader>
            <DialogTitle>
              {step === 1 ? "Tạo trang mới" : "Chọn mẫu"}
            </DialogTitle>
            <DialogDescription>
              {step === 1
                ? "Đặt tên và slug cho trang. Bước tiếp theo bạn chọn mẫu."
                : `Trang /${f.slug} sẽ dùng mẫu này. Sau khi tạo, bạn có thể đổi giao diện nhưng không đổi mẫu.`}
            </DialogDescription>
          </DialogHeader>
          {step === 1 ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="dialog-page-name">Tên trang</Label>
                <Input
                  id="dialog-page-name"
                  placeholder="Tech Review"
                  value={f.name}
                  onChange={(e) => f.setName(e.target.value)}
                  maxLength={80}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="dialog-page-slug">Slug</Label>
                <Input
                  id="dialog-page-slug"
                  placeholder="tech-review"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={f.slug}
                  onChange={(e) => f.setSlug(e.target.value)}
                  aria-invalid={!!f.error || slugBlocked(f.check) || undefined}
                  aria-describedby={
                    "dialog-page-slug-status" +
                    (f.error ? " dialog-page-error" : "")
                  }
                  maxLength={30}
                  required
                />
                <SlugHint
                  id="dialog-page-slug-status"
                  check={f.check}
                  apply={f.setSlug}
                />
              </div>
              {f.error && (
                <Alert id="dialog-page-error" variant="destructive">
                  <AlertDescription>{f.error}</AlertDescription>
                </Alert>
              )}
              {unsaved && (
                <p className="text-sm text-muted-foreground">
                  Trang đang mở có thay đổi chưa lưu. Hãy lưu nháp trước, vì tạo
                  trang mới sẽ bỏ các thay đổi đó.
                </p>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">
                    Hủy
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  disabled={!f.slug.trim() || slugBlocked(f.check)}
                  onClick={() => setStep(2)}
                >
                  Tạo trang
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <TemplatePicker value={f.template} onChange={f.setTemplate} />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={f.pending}
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft />
                  Quay lại
                </Button>
                <Button type="submit" disabled={f.pending}>
                  {f.pending ? "Đang tạo…" : "Xác nhận"}
                </Button>
              </DialogFooter>
            </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
