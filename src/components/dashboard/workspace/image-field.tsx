"use client";

import { createContext, use, useRef, useTransition } from "react";
import { LoaderCircle, Upload } from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/app/(dashboard)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_IMAGE_BYTES, checkVideo } from "@/lib/media";
import { createBrowserSupabase } from "@/lib/supabase/browser";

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

const VIDEO_FAILED = "Không tải được video. Vui lòng thử lại.";

/**
 * Uploads a wallpaper video from the browser straight to Storage with the user's session (Server Actions cannot
 * carry 20 MB). Storage RLS limits inserts to the page's folder; the path is ours, never the client filename.
 */
async function uploadVideo(
  pageId: string,
  file: File,
): Promise<{ url: string } | { error: string }> {
  const type = checkVideo(
    new Uint8Array(await file.slice(0, 16).arrayBuffer()),
    file.size,
    file.type,
  );
  if ("error" in type) return type;
  const supabase = createBrowserSupabase();
  const { data } = (await supabase?.auth.getUser()) ?? {};
  if (!supabase || !data?.user) return { error: VIDEO_FAILED };
  const path = `${pageId.toLowerCase()}/${crypto.randomUUID()}.${type.ext}`;
  const media = supabase.storage.from("linktree-media");
  const { error: uploadError } = await media.upload(path, file, {
    contentType: type.mime,
    upsert: false,
  });
  if (uploadError) return { error: VIDEO_FAILED };
  const { error: rowError } = await supabase.from("media_assets").insert({
    page_id: pageId.toLowerCase(),
    owner_id: data.user.id,
    storage_path: path,
    mime_type: type.mime,
    bytes: file.size,
  });
  if (rowError) {
    await media.remove([path]);
    return { error: VIDEO_FAILED };
  }
  return { url: media.getPublicUrl(path).data.publicUrl };
}

/** Upload a picked MP4/WebM into the folder of the page open in the editor. */
export function useVideoUpload(onChange: (url: string) => void) {
  const file = useRef<HTMLInputElement>(null);
  const pageId = use(UploadPage);
  const [uploading, startUpload] = useTransition();
  const picker = (
    <input
      ref={file}
      type="file"
      hidden
      aria-label="Tải video hình nền"
      accept="video/mp4,video/webm"
      onChange={(e) => {
        const picked = e.target.files?.[0];
        e.target.value = "";
        if (!picked || !pageId) return;
        startUpload(async () => {
          const result = await uploadVideo(pageId, picked).catch(() => ({
            error: VIDEO_FAILED,
          }));
          if ("error" in result) toast.error(result.error);
          else onChange(result.url);
        });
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
  video,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (url: string) => void;
  /** Uploads an MP4/WebM video instead of an image. */
  video?: boolean;
}) {
  const image = useImageUpload(onChange, label);
  const clip = useVideoUpload(onChange);
  const { file, canUpload, uploading, picker } = video ? clip : image;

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
            {uploading ? "Đang tải…" : video ? "Tải video" : "Tải ảnh"}
          </Button>
        )}
        {picker}
      </div>
    </div>
  );
}
