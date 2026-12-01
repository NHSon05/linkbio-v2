"use client";

import { createContext, use, useRef, useTransition } from "react";
import { LoaderCircle, Upload } from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/app/(dashboard)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_IMAGE_BYTES } from "@/lib/media";

/** V2-24c: the page whose folder uploads go to; null hides the upload button (no page open). */
export const UploadPage = createContext<string | null>(null);

/** Upload a picked image into the folder of the page open in the editor. */
export function useImageUpload(onChange: (url: string) => void, label: string) {
  const file = useRef<HTMLInputElement>(null);
  const pageId = use(UploadPage);
  const [uploading, startUpload] = useTransition();

  function upload(picked: File) {
    if (!pageId) return;
    // Checked again on the server; this only avoids sending a file that will be rejected.
    if (picked.size > MAX_IMAGE_BYTES) {
      toast.error("Ảnh tối đa 5 MB.");
      return;
    }
    startUpload(async () => {
      const form = new FormData();
      form.set("pageId", pageId);
      form.set("file", picked);
      const result = await uploadImage(form);
      if ("error" in result) toast.error(result.error);
      else onChange(result.url);
    });
  }

  const picker = (
    <input
      ref={file}
      type="file"
      hidden
      aria-label={`Tải ảnh cho ${label}`}
      accept="image/webp,image/avif,image/png,image/jpeg"
      onChange={(e) => {
        const picked = e.target.files?.[0];
        e.target.value = "";
        if (picked) upload(picked);
      }}
    />
  );
  return { file, canUpload: pageId !== null, uploading, picker };
}

/** Ô đường dẫn ảnh kèm nút tải ảnh lên Storage (FE-05). */
export function ImageField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (url: string) => void;
}) {
  const { file, canUpload, uploading, picker } = useImageUpload(
    onChange,
    label,
  );

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-1.5">
        <Input
          id={id}
          type="url"
          value={value}
          placeholder="https://…"
          onChange={(e) => onChange(e.target.value)}
        />
        {canUpload && (
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => file.current?.click()}
          >
            {uploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {uploading ? "Đang tải…" : "Tải ảnh"}
          </Button>
        )}
        {picker}
      </div>
    </div>
  );
}
