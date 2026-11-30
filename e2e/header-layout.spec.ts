import { expect, test, type Page } from "@playwright/test";
import { createUser, save, signUpAndCreatePage } from "./helpers";

/** The header layout the preview draws ("classic" when the header has no data-header-layout). */
const previewLayout = (page: Page) =>
  page
    .getByRole("region", { name: "Xem trước trang bio" })
    .locator("header")
    .first()
    .evaluate((h) => h.getAttribute("data-header-layout") ?? "classic");

// "Thiết kế header": open the Header row of Giao diện, pick Hero, the preview switches at once, and the choice survives save + reload.
test("header layout: pick Hero, save, reload", async ({ page }) => {
  const owner = await createUser("hdr");
  const slug = await signUpAndCreatePage(page, owner);
  await page.goto(`/?tab=slug&slug=${slug}`);
  const openHeader = () =>
    page.getByRole("button", { name: /^Header/ }).click();
  await openHeader();

  const layouts = page.getByRole("radiogroup", { name: "Bố cục header" });
  const hero = layouts.getByRole("radio", { name: "Hero" });
  await expect(layouts.getByRole("radio", { name: "Classic" })).toBeChecked();
  await expect.poll(() => previewLayout(page)).toBe("classic");

  await hero.click();
  await expect(hero).toBeChecked();
  await expect.poll(() => previewLayout(page)).toBe("hero");

  await save(page);
  await page.reload();
  await openHeader();
  await expect.poll(() => hero.getAttribute("aria-checked")).toBe("true");
  await expect.poll(() => previewLayout(page)).toBe("hero");
});
