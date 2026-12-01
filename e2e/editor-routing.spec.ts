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

test("the picker and editor switch directly between pages, protecting unsaved edits", async ({
  page,
}) => {
  const [owner, otherOwner] = await Promise.all([
    createUser("switch"),
    createUser("second"),
  ]);
  const second = await signUpAndCreatePage(page, otherOwner, "second-" + uid());
  const assignment = await admin()
    .schema("public")
    .from("user_social_page")
    .insert({
      user_id: owner.id,
      social_page_id: otherOwner.socialPageId,
      holding_start_at: new Date().toISOString(),
    });
  if (assignment.error) throw assignment.error;
  const first = await signUpAndCreatePage(page, owner, "first-" + uid());

  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: owner.name });
  const edit = row.getByRole("link", { name: "Chỉnh sửa" });
  await expect(edit).toHaveAttribute("href", "/dashboard/" + first);
  await edit.click();
  await expect(page).toHaveURL("/dashboard/" + first);
  await page.getByRole("link", { name: "Nội dung", exact: true }).click();
  await setProfileName(page, "Thay đổi chưa lưu");

  async function openSwitcher(slug: string) {
    await page
      .getByRole("button", { name: "Đổi trang. Đang sửa /" + slug })
      .click();
    return page.getByRole("dialog", { name: "Đổi trang" });
  }

  const options = await openSwitcher(first);
  await options.getByRole("searchbox", { name: "Tìm trang" }).fill(second);
  const next = options.getByRole("link", { name: "/" + second, exact: true });
  await expect(next).toHaveAttribute(
    "href",
    "/dashboard/" + second + "/content",
  );
  await next.click();
  const confirmation = page.getByRole("dialog", {
    name: "Bỏ thay đổi chưa lưu?",
  });
  await confirmation.getByRole("button", { name: "Tiếp tục sửa" }).click();
  await expect(
    options.getByRole("searchbox", { name: "Tìm trang" }),
  ).toHaveValue(second);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/dashboard/" + first + "/content");
  await expect(profileName(page)).toHaveText("Thay đổi chưa lưu");

  await openSwitcher(first);
  await next.click();
  await confirmation
    .getByRole("link", { name: "Bỏ thay đổi và chuyển" })
    .click();
  await expect(page).toHaveURL("/dashboard/" + second + "/content");

  const back = await openSwitcher(second);
  await back.getByRole("link", { name: "/" + first, exact: true }).click();
  await expect(page).toHaveURL("/dashboard/" + first + "/content");
  await expect(profileName(page)).not.toHaveText("Thay đổi chưa lưu");
});
