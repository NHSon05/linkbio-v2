import { describe, expect, it } from "vitest";
import { checkVideo, sniffImage } from "./media";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((p) =>
      typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p,
    ),
  );

describe("sniffImage", () => {
  it("recognises JPEG, PNG, WebP and AVIF by content", () => {
    expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe(
      "image/jpeg",
    );
    expect(sniffImage(bytes("\x89PNG\r\n\x1a\n", [0, 0]))?.mime).toBe(
      "image/png",
    );
    expect(sniffImage(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "))?.mime).toBe(
      "image/webp",
    );
    expect(sniffImage(bytes([0, 0, 0, 28], "ftypavif"))?.mime).toBe(
      "image/avif",
    );
  });
  it("rejects other content even if named like an image", () => {
    expect(sniffImage(bytes("<svg onload=alert(1)>"))).toBeUndefined();
    expect(sniffImage(bytes("<html><script>"))).toBeUndefined();
    expect(sniffImage(bytes("GIF89a"))).toBeUndefined();
    expect(sniffImage(new Uint8Array())).toBeUndefined();
  });
});

describe("checkVideo", () => {
  const MB = 1024 * 1024;
  it("accepts MP4 and WebM by content up to 20 MB", () => {
    expect(checkVideo(bytes([0, 0, 0, 32], "ftypisom"), 20 * MB)).toEqual({
      mime: "video/mp4",
      ext: "mp4",
    });
    expect(checkVideo(bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f]), 1)).toEqual({
      mime: "video/webm",
      ext: "webm",
    });
  });
  it("rejects other content, AVIF images and files over 20 MB", () => {
    for (const b of [
      bytes("<html><script>"),
      bytes([0, 0, 0, 28], "ftypavif"),
      bytes("RIFF", [1, 2, 3, 4], "AVI "),
      new Uint8Array(),
    ])
      expect(checkVideo(b, 10)).toHaveProperty("error");
    expect(checkVideo(bytes([0, 0, 0, 32], "ftypisom"), 20 * MB + 1)).toEqual({
      error: "Video tối đa 20 MB.",
    });
  });
});
