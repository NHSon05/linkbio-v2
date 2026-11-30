"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { createPage, type CreatePageState } from "@/app/(dashboard)/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { randomSuffix, suggestSlug } from "@/lib/slug";
import { SlugHint, slugBlocked, useSlugCheck } from "./slug-check";
import { TemplatePicker } from "./template-picker";

/**
 * FE-03/V2-13b/V2-24c: create the Linktree of a social page. Pick a preset and slug (checked as you type), then
 * linktree_create_page(). The slug follows the page name until the user edits it; with no name it falls back
 * to the suggestion from the social page's name.
 */
export function CreatePage({
  socialPageId,
  suggestedSlug,
}: {
  socialPageId: string;
  suggestedSlug: string;
}) {
  const [state, action, pending] = useActionState<CreatePageState, FormData>(
    createPage,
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

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="socialPageId" value={socialPageId} />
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
        <p id="new-page-name-hint" className="text-sm text-muted-foreground">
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
