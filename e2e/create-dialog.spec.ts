import { expect, test } from "@playwright/test";
import { createUser, uid, signUpAndCreatePage } from "./helpers";

// Top-bar "Tạo trang mới": name + slug, then a template, then the new page's Nội dung section.
test("top bar creates a page through the dialog", async ({ page }) => {
  await signUpAndCreatePage(page, await createUser("dialog"));
  const slug = "dlg-" + uid();

  await page.getByRole("button", { name: "Tạo trang mới" }).click();
  const dialog = page.getByRole("dialog", { name: "Tạo trang mới" });
  await dialog.getByLabel("Tên trang").fill("Dialog E2E");
  await dialog.getByLabel("Slug", { exact: true }).fill(slug);
  await expect(dialog.locator("#dialog-page-slug-status")).toHaveText(
    "Slug còn trống.",
  );
  await dialog.getByRole("button", { name: "Tạo trang", exact: true }).click();

  const step2 = page.getByRole("dialog", { name: "Chọn mẫu" });
  await step2.getByRole("button", { name: /^Bento/ }).click();
  await step2.getByRole("button", { name: "Xác nhận" }).click();

  await expect(page).toHaveURL(new RegExp(`/dashboard/${slug}/content$`));
  await expect(page.getByRole("combobox", { name: "Chọn slug" })).toContainText(
    "/" + slug,
  );
});

test("Hủy closes the dialog without creating a page", async ({ page }) => {
  await signUpAndCreatePage(page, await createUser("dialog-cancel"));
  await page.getByRole("button", { name: "Tạo trang mới" }).click();
  await page.getByRole("button", { name: "Hủy" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});
