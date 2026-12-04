"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import { createPage, type CreatePageState } from "@/app/(dashboard)/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LinktreePreset } from "@/lib/pages";
import { randomSuffix, suggestSlug } from "@/lib/slug";
import { SlugHint, slugBlocked, useSlugCheck } from "./slug-check";
import { TemplatePicker } from "./template-picker";

export function CreatePageDialog({
  socialPageId,
  socialPageName,
  suggestedSlug,
  presets,
  onClose,
}: {
  socialPageId: string;
  socialPageName: string;
  suggestedSlug: string;
  presets: LinktreePreset[];
  /** Opened in place from the picker: closing hands control back instead of leaving `/?social=…`. */
  onClose?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<"slug" | "preset">("slug");
  const [name, setName] = useState("");
  const [typedSlug, setTypedSlug] = useState<string>();
  const [suffix] = useState(randomSuffix);
  const [template, setTemplate] = useState(
    () => presets.find(({ key }) => key === "classic")?.key ?? presets[0]?.key,
  );
  const [state, action, pending] = useActionState<CreatePageState, FormData>(
    async (previous, form) => {
      const result = await createPage(previous, form);
      setStep("slug");
      return result;
    },
    {},
  );

  const slug =
    typedSlug ?? (name.trim() ? suggestSlug(name, suffix) : suggestedSlug);
  const normalizedSlug = slug.trim().toLowerCase();
  const live = useSlugCheck(normalizedSlug);
  const hasServerAnswer = state.slug === normalizedSlug;
  const check =
    hasServerAnswer && state.suggestion
      ? { status: "taken" as const, suggestion: state.suggestion }
      : live;
  const error = hasServerAnswer && !state.suggestion ? state.error : undefined;
  const canContinue = !!normalizedSlug && !slugBlocked(check);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) {
          setOpen(false);
          if (onClose) onClose();
          else router.replace("/");
        }
      }}
    >
      <DialogContent
        showCloseButton={!pending}
        className={
          step === "preset"
            ? "max-w-[calc(100%-1rem)] max-sm:h-[calc(100dvh-1rem)] max-sm:max-h-[calc(100dvh-1rem)] sm:max-w-[min(1080px,calc(100%-2rem))]"
            : undefined
        }
      >
        <DialogHeader>
          <DialogTitle>
            {step === "slug" ? "Tạo Linktree" : "Chọn mẫu"}
          </DialogTitle>
        </DialogHeader>

        {step === "slug" ? (
          <DialogForm
            key="slug"
            onSubmit={(event) => {
              event.preventDefault();
              if (canContinue) setStep("preset");
            }}
          >
            <DialogBody>
              <DialogDescription>
                Đặt tên và slug cho {socialPageName}.
              </DialogDescription>
              <div className="grid gap-1.5">
                <Label htmlFor="new-page-name">Tên trang</Label>
                <Input
                  autoFocus
                  id="new-page-name"
                  aria-describedby="new-page-name-hint"
                  placeholder={socialPageName}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                />
                <p
                  id="new-page-name-hint"
                  className="text-sm text-muted-foreground"
                >
                  Tên này dùng để gợi ý slug. Bạn có thể đặt tiêu đề hiển thị
                  trong trình chỉnh sửa.
                </p>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="new-page-slug">Slug</Label>
                <Input
                  id="new-page-slug"
                  name="slug"
                  placeholder={suggestedSlug}
                  autoCapitalize="none"
                  spellCheck={false}
                  value={slug}
                  onChange={(event) => setTypedSlug(event.target.value)}
                  aria-invalid={slugBlocked(check) || undefined}
                  aria-describedby={
                    "new-page-slug-status" + (error ? " new-page-error" : "")
                  }
                  maxLength={30}
                  required
                />
                <SlugHint
                  id="new-page-slug-status"
                  check={check}
                  apply={setTypedSlug}
                />
              </div>

              {error && (
                <Alert id="new-page-error" variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </DialogBody>

            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Hủy
                </Button>
              </DialogClose>
              <Button type="submit" disabled={!canContinue}>
                Tiếp tục
              </Button>
            </DialogFooter>
          </DialogForm>
        ) : (
          <DialogForm key="preset" action={action} className="flex-1">
            <DialogBody className="flex-1">
              <DialogDescription>
                Chọn mẫu khởi đầu cho /{normalizedSlug}. Bạn có thể chỉnh giao
                diện sau khi tạo.
              </DialogDescription>
              <input type="hidden" name="socialPageId" value={socialPageId} />
              <input type="hidden" name="slug" value={normalizedSlug} />
              <input type="hidden" name="template" value={template} />
              <TemplatePicker
                options={presets}
                value={template}
                onChange={setTemplate}
                disabled={pending}
              />
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setStep("slug")}
              >
                <ArrowLeft />
                Quay lại
              </Button>
              <Button
                type="submit"
                disabled={pending || !template}
                aria-busy={pending || undefined}
              >
                {pending ? <Loader2 className="animate-spin" /> : <Plus />}
                {pending ? "Đang tạo…" : "Tạo trang"}
              </Button>
            </DialogFooter>
          </DialogForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
