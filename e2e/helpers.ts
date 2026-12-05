import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import {
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";

import {
  editorSection,
  parseWorkspacePath,
  workspaceUrl,
} from "../src/lib/dashboard-url";
import {
  e2eBaseUrl,
  publishableKey,
  secretKey,
  supabaseUrl,
} from "./environment";

const PASSWORD = "e2e-Password-123";

/** The environment guard limits this fixture client to the disposable local Supabase. */
export const admin = () =>
  createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false },
    db: { schema: "linktree" },
  });

export const uid = () => randomUUID().slice(0, 8);

/** Creates an allowed EOS-SOFT employee and assigns a private Social Page fixture. */
export async function createUser(prefix: string) {
  const name = prefix + "-" + uid();
  const email = name + "@example.test";
  const service = admin();
  const eos = service.schema("public");
  const allowlist = await eos
    .from("allowed_emails")
    .insert({ email, status: "active" });
  if (allowlist.error) throw allowlist.error;

  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !data.user)
    throw error ?? new Error("Auth did not create the E2E user.");

  const { id } = data.user;
  const socialPageId = randomUUID();
  const [employee, socialPage] = await Promise.all([
    eos.from("users").upsert({
      id,
      email,
      fullname: name,
      status: "active",
      permission: ["user"],
    }),
    eos.from("social_pages").insert({
      id: socialPageId,
      fullname: name,
      platform_type: "facebook",
      platform_profile_id: socialPageId,
      profile_url: "https://example.test/" + name,
      status: "active",
    }),
  ]);
  if (employee.error) throw employee.error;
  if (socialPage.error) throw socialPage.error;

  const assignment = await eos.from("user_social_page").insert({
    user_id: id,
    social_page_id: socialPageId,
    holding_start_at: new Date().toISOString(),
  });
  if (assignment.error) throw assignment.error;
  return { id, email, name, socialPageId };
}

export type User = Awaited<ReturnType<typeof createUser>>;

/** Stores an actual local GoTrue session in the browser using the app's SSR cookie format. */
export async function signIn(page: Page, user: User) {
  let sessionCookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => sessionCookies,
      setAll: (cookies) => {
        sessionCookies = cookies;
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: PASSWORD,
  });
  if (error) throw error;
  if (!sessionCookies.length)
    throw new Error("Local sign-in did not produce a session cookie.");
  await page.context().addCookies(
    sessionCookies.map(({ name, value }) => ({
      name,
      value,
      url: e2eBaseUrl,
    })),
  );
}

export async function signUp(page: Page, user: User) {
  await signIn(page, user);
  await page.goto("/?" + new URLSearchParams({ social: user.socialPageId }));
  await expect(
    page.getByRole("dialog", { name: "Tạo Linktree" }),
  ).toBeVisible();
}

export async function openPageSettings(page: Page) {
  await page.getByRole("button", { name: /^Đổi trang\. Đang sửa/ }).click();
  await page
    .getByRole("dialog", { name: "Đổi trang", exact: true })
    .getByRole("button", { name: "Quản lý trang", exact: true })
    .click();
  return page.getByRole("dialog", { name: "Quản lý trang", exact: true });
}

export const slugStatus = (page: Page) => page.locator("#new-page-slug-status");

/** Creates a page (default Classic template) with the typed slug, or the pre-filled suggestion when omitted. */
export async function createPage(page: Page, slug?: string) {
  const field = page.getByLabel("Slug", { exact: true });
  if (slug !== undefined) await field.fill(slug);
  await expect(slugStatus(page)).toHaveText("Slug còn trống.");
  const created = await field.inputValue();
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Chọn mẫu" })
    .getByRole("button", { name: "Tạo trang", exact: true })
    .click();
  await expect(page).toHaveURL(
    e2eBaseUrl + workspaceUrl("bio", created.trim().toLowerCase()),
  );
  return created;
}

export async function signUpAndCreatePage(
  page: Page,
  user: User,
  slug?: string,
) {
  await signUp(page, user);
  return createPage(page, slug);
}

/** Changes the current editor section using its canonical slug. */
export function editorUrl(page: Page, tab = "home") {
  const address = parseWorkspacePath(new URL(page.url()).pathname);
  if (!address) throw new Error("No page open in the editor: " + page.url());
  return workspaceUrl(editorSection(tab), address.slug);
}

/** The profile name shown in place in the content header. */
export const profileName = (page: Page) =>
  page.getByRole("button", { name: "Sửa Tên", exact: true });

export async function setProfileName(page: Page, name: string) {
  await profileName(page).click();
  const field = page.getByLabel("Tên", { exact: true });
  await field.fill(name);
  await field.press("Enter");
  await expect(profileName(page)).toHaveText(name);
}

/** Clicks an editor action and waits for its toast. A toast left from the previous click (shown ~4s) must close
 *  first, or a quick second save/publish finds two identical toasts. */
async function act(page: Page, button: string, toast: string | RegExp) {
  const done = page.getByText(toast);
  await expect(done).toHaveCount(0);
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(done).toBeVisible();
}

/** Waits for the editor's autosave (about a second after the last edit) to store the draft. */
export async function save(page: Page) {
  await expect(page.getByText(/^Đã lưu · /)).toBeVisible();
}

export const publish = (page: Page) => act(page, "Xuất bản", /^Đã xuất bản \//);

/** Opens a public page as an anonymous visitor (fresh browser context, no session). */
export async function visit(browser: Browser, path: string) {
  const context = await browser.newContext();
  const visitor = await context.newPage();
  const response = await visitor.goto(path);
  return { visitor, response, close: () => context.close() };
}

/** Asserts that an anonymous visitor sees `name` as the page heading at `path`. */
export async function expectPublicHeading(
  browser: Browser,
  path: string,
  name: string,
) {
  const { visitor, response, close } = await visit(browser, path);
  expect(response?.status()).toBe(200);
  await expect(
    visitor.getByRole("heading", { level: 1, name, exact: true }),
  ).toBeVisible();
  await close();
}

/** The first response for `path` without following redirects. */
export const fetchOnce = (request: APIRequestContext, path: string) =>
  request.get(path, { maxRedirects: 0 });

export async function expectRedirect(
  request: APIRequestContext,
  from: string,
  to: string,
) {
  const response = await fetchOnce(request, from);
  expect(response.status()).toBe(308);
  expect(new URL(response.headers()["location"], "http://x").pathname).toBe(to);
}
