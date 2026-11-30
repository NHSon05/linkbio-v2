import { expect, test, type Page } from "@playwright/test";
import { createUser, save, signUpAndCreatePage } from "./helpers";

const row = (page: Page, name: RegExp) => page.getByRole("button", { name });
const back = (page: Page) =>
  page.getByRole("button", { name: "Quay lại" }).click();
/** The accent colour the preview's renderer uses. */
const previewAccent = (page: Page) =>
  page
    .getByRole("region", { name: "Xem trước trang bio" })
    .locator('[style*="--bio-accent"]')
    .first()
    .evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue("--bio-accent").toLowerCase(),
    );

// Giao diện: rows drill into sub-screens; theme and colour choices survive save + reload.
test("design panel: pick a theme, override the accent, save, reload", async ({
  page,
}) => {
  const owner = await createUser("dsg");
  const slug = await signUpAndCreatePage(page, owner);
  await page.goto(`/?tab=slug&slug=${slug}`);

  await row(page, /^Chủ đề/).click();
  await expect(page.getByRole("heading", { name: "Chủ đề" })).toBeFocused();
  await page.getByRole("button", { name: "Tối", exact: true }).click();
  await back(page);
  await expect(row(page, /^Chủ đề/)).toBeFocused();
  await expect(row(page, /^Chủ đề/)).toContainText("Tối");

  await row(page, /^Màu sắc/).click();
  await page.getByLabel("Màu nhấn").fill("#ff0000");
  await page.keyboard.press("Escape");
  await expect(row(page, /^Chủ đề/)).toContainText("Tùy chỉnh");
  await expect.poll(() => previewAccent(page)).toBe("#ff0000");

  await save(page);
  await page.reload();
  await expect
    .poll(() => row(page, /^Chủ đề/).textContent())
    .toContain("Tùy chỉnh");
  await row(page, /^Màu sắc/).click();
  await expect
    .poll(() => page.getByLabel("Màu nhấn").inputValue())
    .toBe("#ff0000");
  await expect.poll(() => previewAccent(page)).toBe("#ff0000");
  await back(page);
  // The style switch persisted too: resetting the accent brings the Tối name back.
  await row(page, /^Màu sắc/).click();
  await page.getByRole("button", { name: "Đặt lại" }).click();
  await back(page);
  await expect(row(page, /^Chủ đề/)).toContainText("Tối");
});
