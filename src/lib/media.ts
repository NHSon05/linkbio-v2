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
// MP4 major brands. Other ISO-BMFF files share the "ftyp" box: QuickTime MOV ("qt  "), 3GP, HEIC/AVIF images.
const MP4_BRANDS = [
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "iso7",
  "iso8",
  "iso9",
  "mp41",
  "mp42",
  "mp71",
  "avc1",
  "M4V ",
  "dash",
];

/** Detects MP4 (an MP4 brand in "ftyp") or WebM (EBML header) from the first bytes; file.type is not trusted. */
export function sniffVideo(
  bytes: Uint8Array,
): { mime: "video/mp4" | "video/webm"; ext: "mp4" | "webm" } | undefined {
  if (ascii(bytes, 4, 8) === "ftyp" && MP4_BRANDS.includes(ascii(bytes, 8, 12)))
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

// Types browsers report for MP4/WebM files (.m4v is "video/x-m4v"); the bytes still decide.
const DECLARED_VIDEO_TYPES = ["video/mp4", "video/x-m4v", "video/webm"];

/** Client-side check before a wallpaper video upload: the type by content, then the size. */
export function checkVideo(bytes: Uint8Array, size: number, declared = "") {
  // A file the browser itself labels as another type (video/quicktime for .mov) is refused even if its bytes pass.
  const type =
    !declared || DECLARED_VIDEO_TYPES.includes(declared)
      ? sniffVideo(bytes)
      : undefined;
  if (!type)
    return {
      error:
        ascii(bytes, 8, 12) === "qt  " || declared === "video/quicktime"
          ? "Video MOV chưa được hỗ trợ. Hãy xuất sang MP4 hoặc WebM."
          : "Chỉ nhận video MP4 hoặc WebM.",
    } as const;
  if (size > MAX_VIDEO_BYTES) return { error: "Video tối đa 20 MB." } as const;
  return type;
}
