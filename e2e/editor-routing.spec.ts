import { expect, test } from "@playwright/test";
import {
  admin,
  createUser,
  fetchOnce,
  profileName,
  save,
  setProfileName,
  signIn,
  signUpAndCreatePage,
  uid,
} from "./helpers";

test("dashboard tabs preserve the draft and EOS-SOFT links open the same editor", async ({
  page,
}) => {
  const owner = await createUser("routes");
  const slug = await signUpAndCreatePage(page, owner, "routes-" + uid());
  const path = "/dashboard/" + slug;
  await setProfileName(page, "Bản nháp URL");

  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  await expect(page).toHaveURL(path + "/shop");
  await page.goBack();
  await expect(page).toHaveURL(path + "/content");
  await expect(profileName(page)).toHaveText("Bản nháp URL");
  await page.goForward();
  await expect(page).toHaveURL(path + "/shop");
  await expect(profileName(page)).toHaveText("Bản nháp URL");
  await save(page);

  const { data: stored, error } = await admin()
    .from("pages")
    .select("id")
    .eq("slug", slug)
    .single();
  if (error) throw error;
  await page.goto("/?page=" + stored.id + "&tab=slug");
  await expect(page).toHaveURL(path + "/design");
  await expect(
    page.getByRole("heading", { name: "Design", exact: true }),
  ).toBeVisible();
  await page.goto("/?social=" + owner.socialPageId + "&tab=bio");
  await expect(page).toHaveURL(path + "/content");
  await expect(profileName(page)).toHaveText("Bản nháp URL");
  await page.goto("/?slug=" + slug + "&tab=website");
  await expect(page).toHaveURL(path + "/website");
});

test("a deep editor route requires both a session and a visible Social Page", async ({
  browser,
  request,
}) => {
  const owner = await createUser("owner");
  const other = await createUser("other");
  const ownerContext = await browser.newContext();
  try {
    const editor = await ownerContext.newPage();
    const slug = await signUpAndCreatePage(editor, owner, "private-" + uid());
    const path = "/dashboard/" + slug + "/content";
    const response = await fetchOnce(request, path);
    expect(response.status()).toBe(307);
    const login = new URL(response.headers()["location"], "http://localhost");
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("next")).toBe(path);
    expect(
      (await fetchOnce(request, "/dashboard/" + slug + "/invalid")).status(),
    ).toBe(404);

    const otherContext = await browser.newContext();
    try {
      const visitor = await otherContext.newPage();
      await signIn(visitor, other);
      const forbidden = await visitor.goto(path);
      expect(forbidden?.status()).toBe(404);
      await expect(
        visitor.getByText("This page could not be found."),
      ).toBeVisible();
      await expect(
        visitor.getByRole("button", { name: "Lưu nháp" }),
      ).toHaveCount(0);
    } finally {
      await otherContext.close();
    }
  } finally {
    await ownerContext.close();
  }
});
