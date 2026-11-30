import { expect, test, type Page } from "@playwright/test";
import {
  createUser,
  profileName,
  save,
  setProfileName,
  signUpAndCreatePage,
} from "./helpers";

const HANDLE = "son.e2e";
const COLLECTION = "Bộ sưu tập E2E";
const INSIDE = "Trong E2E";
const OUTSIDE = "Ngoài E2E";
const NAME = `bộ sưu tập “${COLLECTION}”`;

const preview = (page: Page) =>
  page.getByRole("region", { name: "Xem trước trang bio" });

/** Element ids of the collection's cards, in order. */
const inside = (page: Page) =>
  page
    .getByRole("list", { name: `Các phần tử trong ${NAME}` })
    .locator(":scope > li[data-element-id]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-element-id")));

/** Picks `type` in the open "Thêm phần tử" picker and names the new card (its title input has focus). */
async function pick(page: Page, type: string, title: string) {
  const picker = page.getByRole("dialog", { name: "Thêm phần tử" });
  await picker.getByRole("button", { name: type, exact: true }).click();
  await expect(picker).toBeHidden();
  const field = page.getByLabel("Chữ trên nút", { exact: true });
  await expect(field).toBeFocused();
  await field.fill(title);
  await field.press("Enter");
}

// Content page (Linktree-style): social quick-add by username, a collection with a layout, a card added inside and
// a top-level card moved in, persisted across a reload, and the Shop tab.
test("content page: social quick-add, collections, shop tab", async ({
  page,
}) => {
  const owner = await createUser("ct");
  await signUpAndCreatePage(page, owner);
  await expect(
    page.getByRole("heading", { level: 1, name: "Nội dung" }),
  ).toBeVisible();

  await test.step("add Instagram from its icon by username", async () => {
    await page
      .getByRole("button", { name: "Thêm Instagram", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Thêm biểu tượng Instagram",
    });
    const add = dialog.getByRole("button", { name: "Thêm", exact: true });
    await expect(add).toBeDisabled();
    const field = dialog.getByLabel("Nhập tên người dùng Instagram");
    await field.fill("son e2e");
    await expect(dialog.getByText(/chỉ gồm chữ không dấu/)).toBeVisible();
    await expect(add).toBeDisabled();
    await field.fill("@" + HANDLE);
    await add.click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Sửa Instagram", exact: true }),
    ).toBeVisible();
    await expect(
      preview(page).locator(`a[href="https://www.instagram.com/${HANDLE}"]`),
    ).toBeVisible();
  });

  let collectionId = "";
  await test.step("add a collection, title it and pick Grid", async () => {
    await page
      .getByRole("button", { name: "Thêm bộ sưu tập", exact: true })
      .click();
    const title = page.getByLabel("Tiêu đề bộ sưu tập", { exact: true });
    await expect(title).toBeFocused();
    await title.fill(COLLECTION);
    await title.press("Enter");
    const card = page.locator("li[data-collection]").first();
    collectionId = (await card.getAttribute("data-element-id"))!;
    await page
      .getByRole("radiogroup", { name: `Bố cục ${NAME}` })
      .getByRole("radio", { name: "Lưới", exact: true })
      .click();
  });

  await test.step("add a link inside, then move a top-level link in", async () => {
    await page
      .getByRole("button", { name: `Thêm vào ${NAME}`, exact: true })
      .click();
    await pick(page, "Nút liên kết", INSIDE);

    await page.getByRole("button", { name: "Thêm", exact: true }).click();
    await pick(page, "Nút liên kết", OUTSIDE);
    await page
      .getByRole("button", {
        name: `Chuyển ${OUTSIDE} vào bộ sưu tập…`,
        exact: true,
      })
      .click();
    await page.getByRole("menuitem", { name: COLLECTION, exact: true }).click();
    await expect.poll(() => inside(page)).toHaveLength(2);
  });

  const children = await inside(page);
  await save(page);
  await page.reload();

  await test.step("the collection persisted and shows in the preview", async () => {
    await expect.poll(() => inside(page)).toEqual(children);
    await expect(
      page
        .locator(`li[data-element-id="${collectionId}"]`)
        .getByRole("radio", { name: "Lưới", exact: true }),
    ).toBeChecked();
    const box = preview(page).locator('[data-collection="grid"]');
    await expect(
      box.getByRole("heading", { level: 2, name: COLLECTION }),
    ).toBeVisible();
    await expect(box.getByText(INSIDE, { exact: true })).toBeVisible();
    await expect(box.getByText(OUTSIDE, { exact: true })).toBeVisible();
    await expect(
      preview(page).locator(`a[href="https://www.instagram.com/${HANDLE}"]`),
    ).toBeVisible();
  });

  await test.step("the Shop tab shows the products UI, and its deep link works", async () => {
    await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
    await expect(page).toHaveURL(/\/shop$/);
    await expect(page.getByLabel("Đường dẫn sản phẩm")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("tab", { name: "Cửa hàng", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Đường dẫn sản phẩm")).toBeVisible();
    await page.getByRole("tab", { name: "Liên kết", exact: true }).click();
    await expect(page).toHaveURL(/\/content$/);
  });
});

// Dashboard URLs are paths: old /?tab=…&slug=… links redirect, and switching sections keeps unsaved drafts
// (history.pushState, no remount); Back/Forward and reload keep the section.
test("dashboard paths: old links redirect and sections keep the draft", async ({
  page,
}) => {
  const owner = await createUser("url");
  const slug = await signUpAndCreatePage(page, owner);

  await page.goto(`/?tab=bio&slug=${slug}`);
  await expect(page).toHaveURL(
    (url) => url.pathname === `/dashboard/${slug}/content`,
  );

  await setProfileName(page, "Unsaved Title");
  const unsaved = page.getByText("Có thay đổi chưa lưu");
  await expect(unsaved).toBeVisible();
  await page.getByRole("link", { name: "Design", exact: true }).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === `/dashboard/${slug}/design`,
  );
  await expect(unsaved).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(
    (url) => url.pathname === `/dashboard/${slug}/content`,
  );
  await expect(profileName(page)).toHaveText("Unsaved Title");
  await expect(unsaved).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(
    (url) => url.pathname === `/dashboard/${slug}/design`,
  );
  await expect(unsaved).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(
    (url) => url.pathname === `/dashboard/${slug}/design`,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Thiết kế theo slug" }),
  ).toBeVisible();
});
