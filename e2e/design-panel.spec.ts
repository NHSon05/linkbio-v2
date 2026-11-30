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

/** The preview's page root (BioPage's outer element). */
const previewRoot = (page: Page) =>
  page
    .getByRole("region", { name: "Xem trước trang bio" })
    .locator("[data-style]")
    .first();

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
  await page.getByLabel("Nút", { exact: true }).fill("#ff0000");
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
    .poll(() => page.getByLabel("Nút", { exact: true }).inputValue())
    .toBe("#ff0000");
  await expect.poll(() => previewAccent(page)).toBe("#ff0000");
  await back(page);
  // The style switch persisted too: resetting the accent brings the Tối name back.
  await row(page, /^Màu sắc/).click();
  await page.getByRole("button", { name: "Đặt lại" }).click();
  await back(page);
  await expect(row(page, /^Chủ đề/)).toContainText("Tối");
});

// Nút + Màu sắc: Outline with the hard shadow and a title colour survive save + reload.
test("design panel: outline buttons, hard shadow, title colour", async ({
  page,
}) => {
  const owner = await createUser("dsb");
  const slug = await signUpAndCreatePage(page, owner);
  await page.goto(`/?tab=slug&slug=${slug}`);

  await row(page, /^Nút/).click();
  const outline = page
    .getByRole("radiogroup", { name: "Kiểu nút" })
    .getByRole("radio", { name: "Viền" });
  await outline.click();
  await expect(outline).toBeChecked();
  const hard = page
    .getByRole("radiogroup", { name: "Bóng nút" })
    .getByRole("radio", { name: "Cứng" });
  await hard.click();
  await expect(hard).toBeChecked();
  await back(page);
  await expect(row(page, /^Nút/)).toContainText("Viền");

  await row(page, /^Màu sắc/).click();
  const title = page.getByLabel("Tiêu đề", { exact: true });
  await title.fill("#12345");
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await title.fill("#123456");
  await expect(title).not.toHaveAttribute("aria-invalid", "true");
  await back(page);

  const check = async () => {
    const root = previewRoot(page);
    await expect
      .poll(() => root.getAttribute("data-button-style"))
      .toBe("outline");
    await expect
      .poll(() => root.getAttribute("data-button-shadow"))
      .toBe("hard");
    await expect
      .poll(() =>
        root.evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue("--bio-title"),
        ),
      )
      .toBe("#123456");
  };
  await check();

  await save(page);
  await page.reload();
  await expect.poll(() => row(page, /^Nút/).textContent()).toContain("Viền");
  await check();
  await row(page, /^Màu sắc/).click();
  await expect
    .poll(() => page.getByLabel("Tiêu đề", { exact: true }).inputValue())
    .toBe("#123456");
});
