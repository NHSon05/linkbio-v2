import { expect, test } from "@playwright/test";
import {
  admin,
  createUser,
  fetchOnce,
  profileName,
  publish,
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

  // The Liên kết | Cửa hàng tabs switch in place: same URL, no history entry.
  const history = await page.evaluate(() => window.history.length);
  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Cửa hàng", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.location.pathname)).toBe(
    path + "/content",
  );
  await page.getByRole("tab", { name: "Liên kết", exact: true }).click();
  expect(await page.evaluate(() => window.location.pathname)).toBe(
    path + "/content",
  );
  expect(await page.evaluate(() => window.history.length)).toBe(history);
  await expect(profileName(page)).toHaveText("Bản nháp URL");
  // A deep link to /shop still opens on Cửa hàng.
  await save(page);
  await page.goto(path + "/shop");
  await expect(
    page.getByRole("tab", { name: "Cửa hàng", exact: true }),
  ).toHaveAttribute("aria-selected", "true");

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

test("the picker and editor switch directly between pages, keeping autosaved edits", async ({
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
  await setProfileName(page, "Tự lưu");
  await save(page);

  async function openSwitcher(slug: string) {
    await page
      .getByRole("button", { name: "Đổi trang. Đang sửa /" + slug })
      .click();
    return page.getByRole("dialog", { name: "Đổi trang" });
  }

  // Autosaved edits need no confirmation and are still there after switching away and back.
  const options = await openSwitcher(first);
  await options.getByRole("searchbox", { name: "Tìm trang" }).fill(second);
  const next = options.getByRole("link", { name: "/" + second, exact: true });
  await expect(next).toHaveAttribute(
    "href",
    "/dashboard/" + second + "/content",
  );
  await next.click();
  await expect(page).toHaveURL("/dashboard/" + second + "/content");

  const back = await openSwitcher(second);
  await back.getByRole("link", { name: "/" + first, exact: true }).click();
  await expect(page).toHaveURL("/dashboard/" + first + "/content");
  await expect(profileName(page)).toHaveText("Tự lưu");

  await setProfileName(page, "Giữ bản nháp");
  await page.getByRole("link", { name: "Tổng quan", exact: true }).click();
  const cards = page.getByRole("region", { name: "Linktree của bạn" });
  await expect(cards.getByRole("listitem")).toHaveCount(2);
  const cardEdit = (slug: string) =>
    cards.locator(`a[href="/dashboard/${slug}/content"]`);
  page.once("dialog", (dialog) => dialog.dismiss());
  await cardEdit(second).click();
  await expect(page).toHaveURL("/dashboard/" + first);
  await cardEdit(first).click();
  await expect(profileName(page)).toHaveText("Giữ bản nháp");
  await page.getByRole("link", { name: "Tổng quan", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await cardEdit(second).click();
  await expect(page).toHaveURL("/dashboard/" + second + "/content");
});

test("the overview shares published pages, shows the account avatar, and opens creation from the switcher", async ({
  page,
  context,
}) => {
  const [owner, spare] = await Promise.all([
    createUser("share"),
    createUser("share-spare"),
  ]);
  const image = "https://example.test/share-avatar.png";
  await page.route(image, (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOK0AAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  const user = await admin().auth.admin.updateUserById(owner.id, {
    user_metadata: { avatar_url: image, full_name: "Tài khoản thử nghiệm" },
  });
  if (user.error) throw user.error;
  const assignment = await admin()
    .schema("public")
    .from("user_social_page")
    .insert({
      user_id: owner.id,
      social_page_id: spare.socialPageId,
      holding_start_at: new Date().toISOString(),
    });
  if (assignment.error) throw assignment.error;

  const slug = await signUpAndCreatePage(page, owner, "share-" + uid());
  await expect(page.locator(`img[src="${image}"]`)).toHaveAttribute(
    "referrerpolicy",
    "no-referrer",
  );
  const home = page.getByRole("link", { name: "Tổng quan", exact: true });
  const content = page.getByRole("link", { name: "Nội dung", exact: true });
  const share = page.getByRole("button", {
    name: "Chia sẻ liên kết công khai",
  });
  const sheet = page.getByRole("dialog", {
    name: "Chia sẻ Linktree",
    exact: true,
  });
  const shareBody = sheet.locator('[data-slot="dialog-body"]');
  await home.click();
  await share.click();
  await expect(sheet.locator('[data-slot="dialog-header"]')).toHaveCSS(
    "border-bottom-width",
    "1px",
  );
  await expect(sheet.locator('[data-slot="dialog-footer"]')).toHaveCount(0);
  await expect(
    sheet.getByText("Xuất bản trang để người khác có thể mở liên kết."),
  ).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: "Sao chép link" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  await content.click();
  await publish(page);
  await home.click();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const publicUrl = new URL("/" + slug, page.url()).href;
  await page
    .getByRole("region", { name: "Linktree của bạn" })
    .getByRole("button", { name: /^Sao chép liên kết / })
    .click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(publicUrl);
  await share.click();
  await expect(
    sheet.getByRole("heading", { name: "Chia sẻ Linktree", exact: true }),
  ).toBeFocused();
  await expect(
    sheet.getByRole("textbox", { name: "Liên kết công khai" }),
  ).toHaveValue(publicUrl);
  await shareBody.getByRole("button", { name: "Sao chép link" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(publicUrl);
  await sheet.getByRole("button", { name: "Mã QR", exact: true }).click();
  await expect(
    sheet.locator('canvas[title="Mã QR của Linktree"]'),
  ).toBeVisible();
  await page.setViewportSize({ width: 375, height: 750 });
  await expect(sheet).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(375);
  await page.setViewportSize({ width: 1440, height: 950 });
  await sheet.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(sheet).toBeHidden();

  await page
    .getByRole("button", { name: "Đổi trang. Đang sửa /" + slug })
    .click();
  const dropdown = page.getByRole("dialog", { name: "Đổi trang", exact: true });
  await expect(dropdown).toBeVisible();
  await dropdown
    .getByRole("link", { name: "Tạo Linktree", exact: true })
    .click();
  await expect(page).toHaveURL("/?create=1");
  await expect(
    page.getByRole("heading", { name: "Tạo Linktree", exact: true }),
  ).toBeVisible();
  const pages = page.getByRole("list", { name: "Trang mạng xã hội của bạn" });
  await expect(pages.getByText(owner.name, { exact: true })).toHaveCount(0);
  await pages
    .getByRole("listitem")
    .filter({ hasText: spare.name })
    .getByRole("link", { name: "Tạo Linktree", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Tạo Linktree", exact: true }),
  ).toBeVisible();
});
