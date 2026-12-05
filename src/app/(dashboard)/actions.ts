"use server";

import { updateTag } from "next/cache";
import { workspaceUrl } from "@/lib/dashboard-url";
import { redirect } from "next/navigation";
import {
  createSessionClient,
  INACTIVE_LOGIN,
  requireActiveUser,
  requireUser,
  signOutLocal,
} from "@/lib/auth";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/media";
import { listRecentWorkspaceCards, readDraft, UUID } from "@/lib/pages";
import { pageTag, pathTag } from "@/lib/publishing/published";
import { createRateLimiter } from "@/lib/rate-limit";
import { draftProblem } from "@/lib/elements/list";
import { PageConfigV2Schema } from "@/lib/schemas/page-v2";
import { toV2 } from "@/lib/schemas/to-v2";
import {
  RPC_MESSAGES,
  rpcErrorKind,
  type RpcErrorKind,
} from "@/lib/rpc-errors";
import {
  GLOBAL_SLUG,
  isValidGlobalSlug,
  slugify,
  withSuffix,
} from "@/lib/slug";

const SLUG_HINT = RPC_MESSAGES.invalid_slug;
const NOT_FOUND = RPC_MESSAGES.page_not_found;
const TEMPLATE_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

type RpcError = { message?: string | null; code?: string | null } | null;

/**
 * V2-24c/d: the kind of a failed linktree_* call. An expired session goes to /login; INACTIVE_USER (the account
 * left Eosoft's whitelist or was deactivated) signs out and shows "Tài khoản chưa được cấp quyền" on /login.
 * Both redirect, so they never return.
 */
async function failure(error: RpcError, status: number) {
  const kind = rpcErrorKind(error, status);
  if (kind === "unauthenticated") redirect("/login");
  if (kind === "inactive") {
    await signOutLocal();
    redirect(INACTIVE_LOGIN);
  }
  return kind;
}

/** Logs unexpected failures by code only; the raw database message never reaches the user. */
function logUnexpected(what: string, kind: RpcErrorKind, error: RpcError) {
  if (kind === "unknown" || kind === "forbidden")
    console.error(what + " failed", error?.code || "unknown");
}

/** List only editable addresses under the caller's session RLS. */
export async function listWorkspaceSlugs(): Promise<string[]> {
  await requireActiveUser();
  const supabase = await createSessionClient();
  const slugs: string[] = [];
  const batchSize = 250;
  let after = "";

  for (;;) {
    const { data, error } = await supabase
      .from("pages")
      .select("slug")
      .gt("slug", after)
      .order("slug")
      .limit(batchSize);
    if (error) throw new Error("Không tải được danh sách trang.");
    for (const { slug } of data) {
      if (typeof slug === "string" && isValidGlobalSlug(slug)) slugs.push(slug);
    }
    if (data.length < batchSize) return slugs;
    after = data[data.length - 1].slug;
  }
}

export async function listWorkspaceCards(currentSlug: string) {
  await requireActiveUser();
  if (!isValidGlobalSlug(currentSlug)) throw new Error(SLUG_HINT);
  return listRecentWorkspaceCards(currentSlug);
}

export type CreatePageState = {
  slug?: string;
  template?: string;
  error?: string;
  /** A free-looking slug to offer after SLUG_TAKEN (V2-13b). */
  suggestion?: string;
};

/** FE-03/V2-24c: create the Linktree of a social page from a preset through linktree_create_page(). */
export async function createPage(
  _: CreatePageState,
  form: FormData,
): Promise<CreatePageState> {
  const socialPageId = String(form.get("socialPageId") ?? "");
  const slug = String(form.get("slug") ?? "")
    .trim()
    .toLowerCase();
  const template = String(form.get("template") ?? "");
  if (!UUID.test(socialPageId))
    return { slug, template, error: RPC_MESSAGES.social_page_not_found };
  if (!TEMPLATE_KEY.test(template))
    return { slug, template, error: RPC_MESSAGES.template_not_found };
  if (!isValidGlobalSlug(slug)) return { slug, template, error: SLUG_HINT };

  await requireUser();
  const supabase = await createSessionClient();
  const { data, error, status } = await supabase.rpc("linktree_create_page", {
    p_social_page_id: socialPageId,
    p_template_key: template,
    p_slug: slug,
  });
  if (error) {
    const kind = await failure(error, status);
    // Another holder created it meanwhile: the deep link opens that Linktree's editor.
    if (kind === "linktree_exists")
      redirect("/?" + new URLSearchParams({ social: socialPageId }));
    if (kind === "slug_taken")
      return {
        slug,
        template,
        error: RPC_MESSAGES.slug_taken,
        suggestion: withSuffix(slugify(slug)),
      };
    if (
      kind === "invalid_slug" ||
      kind === "social_page_not_found" ||
      kind === "template_not_found" ||
      kind === "forbidden"
    )
      return { slug, template, error: RPC_MESSAGES[kind] };
    logUnexpected("Create page", kind, error);
    return {
      slug,
      template,
      error: "Không tạo được trang. Kiểm tra slug và thử lại.",
    };
  }
  // linktree_create_page returns the new linktree.pages row.
  const row = (Array.isArray(data) ? data[0] : data) as { id?: unknown } | null;
  const pageId = typeof row?.id === "string" ? row.id : "";
  // The new address may have cached a 404.
  updateTag(pathTag("/" + slug));
  redirect(
    UUID.test(pageId)
      ? workspaceUrl("bio", slug)
      : "/?" + new URLSearchParams({ social: socialPageId }),
  );
}

export type SaveDraftResult =
  | { revision: number }
  /** On a conflict, `latestRevision` is the newer draft's revision, so the editor can save over it on request. */
  | { error: string; conflict?: boolean; latestRevision?: number };

/** FE-04/V2-57: append a v2 draft version if nobody saved since `expectedRevision`. */
export async function saveDraft(
  pageId: string,
  expectedRevision: number,
  draft: unknown,
): Promise<SaveDraftResult> {
  if (!UUID.test(String(pageId)) || !Number.isInteger(expectedRevision))
    return { error: NOT_FOUND };
  // Same validation as the public read path; linktree_save_draft() checks access and the presetId (D4).
  const problem = draftProblem(draft);
  if (problem) return { error: problem };
  const config = PageConfigV2Schema.parse(draft);

  const supabase = await createSessionClient();
  const { data, error, status } = await supabase.rpc("linktree_save_draft", {
    p_page_id: pageId,
    p_expected_revision: expectedRevision,
    p_config: config,
  });
  if (error) {
    const kind = await failure(error, status);
    if (kind === "revision_conflict") {
      const latest = await readDraft(pageId).catch(() => null);
      return {
        conflict: true,
        error: RPC_MESSAGES.revision_conflict,
        latestRevision: latest?.revision,
      };
    }
    if (
      kind === "page_not_found" ||
      kind === "invalid_config" ||
      kind === "forbidden"
    )
      return { error: RPC_MESSAGES[kind] };
    logUnexpected("Save draft", kind, error);
    // Only the short code reaches the user, never the raw database message.
    return {
      error: `Không lưu được bản nháp (lỗi ${error.code || status}). Vui lòng thử lại.`,
    };
  }
  return { revision: Number((data as { revision: number }[])[0].revision) };
}

export type UploadImageResult = { url: string } | { error: string };

/**
 * FE-05/V2-24c: store an image in the page's folder (`<page_id>/…` in bucket linktree-media) and return its
 * public URL. Storage and media_assets policies allow it only for holders of the page's social page and
 * elevated users.
 */
export async function uploadImage(form: FormData): Promise<UploadImageResult> {
  const user = await requireUser();
  const pageId = String(form.get("pageId") ?? "");
  if (!UUID.test(pageId)) return { error: NOT_FOUND };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: "Chọn một ảnh để tải lên." };
  if (file.size > MAX_IMAGE_BYTES) return { error: "Ảnh tối đa 5 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return { error: "Chỉ nhận ảnh JPG, PNG, WebP hoặc AVIF." };

  const supabase = await createSessionClient();
  // Server-chosen name: no client filename reaches the path. The page id is a checked uuid.
  const path = `${pageId.toLowerCase()}/${crypto.randomUUID()}.${type.ext}`;
  const media = supabase.storage.from("linktree-media");
  const { error: uploadError } = await media.upload(path, bytes, {
    contentType: type.mime,
    upsert: false,
  });
  if (uploadError) {
    console.error("Image upload failed", uploadError.name);
    return { error: "Không tải được ảnh. Vui lòng thử lại." };
  }
  const { error: rowError } = await supabase.from("media_assets").insert({
    page_id: pageId.toLowerCase(),
    owner_id: user.id,
    storage_path: path,
    mime_type: type.mime,
    bytes: bytes.length,
  });
  if (rowError) {
    console.error("Media record failed", rowError.code || "unknown");
    await media.remove([path]);
    return { error: "Không tải được ảnh. Vui lòng thử lại." };
  }
  return { url: media.getPublicUrl(path).data.publicUrl };
}

export type PageActionResult =
  { error: string; suggestion?: string } | undefined;

/** FE-07: change a page's slug through linktree_rename_page(), which also keeps published links working. */
export async function renamePage(
  pageId: string,
  newSlug: string,
): Promise<PageActionResult> {
  const slug = String(newSlug).trim().toLowerCase();
  if (!isValidGlobalSlug(slug)) return { error: SLUG_HINT };
  if (!UUID.test(String(pageId))) return { error: NOT_FOUND };

  await requireUser();
  const supabase = await createSessionClient();
  const { error, status } = await supabase.rpc("linktree_rename_page", {
    p_page_id: pageId,
    p_new_slug: slug,
  });
  if (error) {
    const kind = await failure(error, status);
    if (kind === "slug_taken")
      return {
        error: RPC_MESSAGES.slug_taken,
        suggestion: withSuffix(slugify(slug)),
      };
    if (
      kind === "page_not_found" ||
      kind === "invalid_slug" ||
      kind === "forbidden"
    )
      return { error: RPC_MESSAGES[kind] };
    logUnexpected("Rename page", kind, error);
    return { error: "Không đổi được slug. Vui lòng thử lại." };
  }
  // The page's entry covers the old address (now a redirect); the new path may have cached a 404.
  updateTag(pageTag(pageId));
  updateTag(pathTag("/" + slug));
  redirect(workspaceUrl("slug", slug));
}

/** FE-07: delete a page through linktree_delete_page(); versions, redirects, media rows and analytics go with it. */
export async function deletePage(pageId: string): Promise<PageActionResult> {
  if (!UUID.test(String(pageId))) return { error: NOT_FOUND };
  await requireUser();
  const supabase = await createSessionClient();
  const { error, status } = await supabase.rpc("linktree_delete_page", {
    p_page_id: pageId,
  });
  if (error) {
    const kind = await failure(error, status);
    if (kind === "page_not_found" || kind === "forbidden")
      return { error: RPC_MESSAGES[kind] };
    logUnexpected("Delete page", kind, error);
    return { error: "Không xóa được trang. Vui lòng thử lại." };
  }
  updateTag(pageTag(pageId));
  redirect("/");
}

export type PublishResult =
  { revision: number } | { error: string; conflict?: boolean };

/** PUB-01: make the reviewed draft revision live, then refresh the public page's cache. */
export async function publishPage(
  pageId: string,
  expectedRevision: number,
): Promise<PublishResult> {
  if (!UUID.test(String(pageId)) || !Number.isInteger(expectedRevision))
    return { error: NOT_FOUND };
  await requireUser();
  // linktree_publish_page() doesn't validate the config: check the exact revision it would publish, with the
  // same parse the public page uses, so a draft saved past the app's checks never goes live (and 404s).
  let draft: Awaited<ReturnType<typeof readDraft>>;
  try {
    draft = await readDraft(pageId);
  } catch (err) {
    console.error("Publish check failed", err);
    return { error: "Không xuất bản được. Vui lòng thử lại." };
  }
  if (!draft) return { error: NOT_FOUND };
  if (draft.revision !== expectedRevision)
    return {
      conflict: true,
      error: "Trang đã được lưu ở nơi khác. Tải lại trang trước khi xuất bản.",
    };
  try {
    toV2(draft.config);
  } catch {
    return {
      error:
        "Bản nháp này không hợp lệ nên chưa thể xuất bản. Sửa và lưu lại bản nháp rồi thử lại.",
    };
  }
  const supabase = await createSessionClient();
  const { data, error, status } = await supabase
    .rpc("linktree_publish_page", {
      p_page_id: pageId,
      p_expected_revision: expectedRevision,
    })
    .single<{ revision: number; slug: string }>();
  if (error) {
    const kind = await failure(error, status);
    if (kind === "revision_conflict")
      return {
        conflict: true,
        error:
          "Trang đã được lưu ở nơi khác. Tải lại trang trước khi xuất bản.",
      };
    if (kind === "page_not_found" || kind === "forbidden")
      return { error: RPC_MESSAGES[kind] };
    logUnexpected("Publish", kind, error);
    return { error: "Không xuất bản được. Vui lòng thử lại." };
  }
  updateTag(pageTag(pageId));
  updateTag(pathTag("/" + data.slug));
  return { revision: Number(data.revision) };
}

const SLUG_STATUSES = ["available", "invalid", "reserved", "taken"] as const;
export type SlugStatus = (typeof SLUG_STATUSES)[number];
export type SlugCheck =
  { status: SlugStatus; suggestion?: string } | { error: string };

// Debounced typing in two forms stays well below this; it only stops scripted slug enumeration.
const allowSlugCheck = createRateLimiter(30, 60_000);

/** V2-13b/c: whether a slug is free system-wide, with a suggestion when it is taken or reserved. */
export async function checkSlug(slug: string): Promise<SlugCheck> {
  const value = String(slug).trim().toLowerCase();
  const user = await requireUser();
  if (!allowSlugCheck(user.id))
    return { error: "Kiểm tra quá nhiều lần. Đợi một phút rồi thử lại." };
  // Same pattern as linktree_slug_available(); skips the database for obviously bad input.
  if (!GLOBAL_SLUG.test(value)) return { status: "invalid" };

  const supabase = await createSessionClient();
  const { data, error, status } = await supabase.rpc(
    "linktree_slug_available",
    { p_slug: value },
  );
  if (error) {
    const kind = await failure(error, status);
    logUnexpected("Slug check", kind, error);
    return { error: "Không kiểm tra được slug. Vui lòng thử lại." };
  }
  const result = SLUG_STATUSES.find((s) => s === data);
  if (!result) return { error: "Không kiểm tra được slug. Vui lòng thử lại." };
  return result === "taken" || result === "reserved"
    ? { status: result, suggestion: withSuffix(slugify(value)) }
    : { status: result };
}
