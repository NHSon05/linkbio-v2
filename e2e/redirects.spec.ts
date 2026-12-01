import { expect, test } from "@playwright/test";
import {
  admin,
  createUser,
  expectPublicHeading,
  expectRedirect,
  setProfileName,
  publish,
  signUpAndCreatePage,
  uid,
  type User,
  editorUrl,
  openPageSettings,
} from "./helpers";
import type { Browser, Page } from "@playwright/test";

async function publishedPage(browser: Browser, user: User, slug: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signUpAndCreatePage(page, user, slug);
  await setProfileName(page, "Redirect Page");
  await publish(page);
  return { ctx, page };
}

async function rename(page: Page, to: string) {
  await page.goto(editorUrl(page, "slug"));
  const settings = await openPageSettings(page);
  await settings.getByLabel("Slug", { exact: true }).fill(to);
  await expect(settings.locator("#page-slug-status")).toHaveText(
    "Slug còn trống.",
  );
  await settings.getByRole("button", { name: "Đổi slug", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${to}/design$`));
  const updated = await openPageSettings(page);
  await expect(updated.getByLabel("Slug", { exact: true })).toHaveValue(to);
  await page.keyboard.press("Escape");
}

// V2-13c / V2-14c: after renaming a published page, /{old} answers 308 to /{new}.
test("renamed published page redirects the old slug", async ({
  browser,
  request,
}) => {
  const user = await createUser("ren");
  const from = `old-${uid()}`;
  const to = `new-${uid()}`;
  const { ctx, page } = await publishedPage(browser, user, from);
  const { data, error } = await admin().from("pages").select("id").eq("slug", from).single();
  if (error) throw error;

  await rename(page, to);
  await page.goto("/?page=" + data.id + "&tab=slug");
  await expect(page).toHaveURL(new RegExp(`/dashboard/${to}/design$`));
  expect((await page.goto(`/dashboard/${from}/design`))?.status()).toBe(404);
  await expectRedirect(request, `/${from}`, `/${to}`);
  await expectPublicHeading(browser, `/${to}`, "Redirect Page");
  await ctx.close();
});

// Same flow, but /{old} was visited before the rename (the normal case for a live page).
test("renamed page redirects even after the old slug was visited", async ({
  browser,
  request,
}) => {
  const user = await createUser("rev");
  const from = `old-${uid()}`;
  const to = `new-${uid()}`;
  const { ctx, page } = await publishedPage(browser, user, from);
  await expectPublicHeading(browser, `/${from}`, "Redirect Page");

  await rename(page, to);
  await expectRedirect(request, `/${from}`, `/${to}`);
  await expectPublicHeading(browser, `/${to}`, "Redirect Page");
  await ctx.close();
});
