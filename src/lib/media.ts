/** Matches media_assets.bytes and the `media` bucket's file_size_limit. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** Detects the image type from the file's first bytes; the browser's MIME type is not trusted. */
export function sniffImage(
  bytes: Uint8Array,
): { mime: string; ext: string } | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return { mime: "image/jpeg", ext: "jpg" };
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n")
    return { mime: "image/png", ext: "png" };
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  if (
    ascii(bytes, 4, 8) === "ftyp" &&
    ["avif", "avis"].includes(ascii(bytes, 8, 12))
  )
    return { mime: "image/avif", ext: "avif" };
  return undefined;
}

/** Wallpaper videos: the `linktree-media` bucket accepts MP4 and WebM up to this size. */
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
// ISO-BMFF image brands share MP4's "ftyp" box.
const IMAGE_BRANDS = ["avif", "avis", "heic", "heix", "mif1", "msf1"];

/** Detects MP4 ("ftyp" at offset 4) or WebM (EBML header) from the first bytes; file.type is not trusted. */
export function sniffVideo(
  bytes: Uint8Array,
): { mime: "video/mp4" | "video/webm"; ext: "mp4" | "webm" } | undefined {
  if (
    ascii(bytes, 4, 8) === "ftyp" &&
    !IMAGE_BRANDS.includes(ascii(bytes, 8, 12))
  )
    return { mime: "video/mp4", ext: "mp4" };
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return { mime: "video/webm", ext: "webm" };
  return undefined;
}

/** Client-side check before a wallpaper video upload: the type by content, then the size. */
export function checkVideo(bytes: Uint8Array, size: number) {
  const type = sniffVideo(bytes);
  if (!type) return { error: "Chỉ nhận video MP4 hoặc WebM." } as const;
  if (size > MAX_VIDEO_BYTES) return { error: "Video tối đa 20 MB." } as const;
  return type;
}
