import { z } from "zod";
import { safeUrl } from "@/lib/renderer/blocks";

/** Empty, an http(s) URL or a same-site path, as accepted by the renderer. */
export const UrlSchema = z
  .string()
  .max(2048)
  .refine(
    (value) => value === "" || safeUrl(value) !== undefined,
    "Chỉ dùng liên kết http(s)",
  );
