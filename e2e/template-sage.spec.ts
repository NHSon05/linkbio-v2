import { expect, test } from "@playwright/test";
import { workspaceUrl } from "../src/lib/dashboard-url";
import { e2eBaseUrl } from "./environment";
import { createUser, signUp, slugStatus } from "./helpers";

test("Lá xanh can be selected when creating a Linktree", async ({ page }) => {
  const owner = await createUser("sage");
  await signUp(page, owner);
  await expect(slugStatus(page)).toHaveText("Slug còn trống.");
  const slug = await page.getByLabel("Slug", { exact: true }).inputValue();

  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Chọn mẫu" });
  const sage = picker.getByRole("button", { name: "Lá xanh", exact: true });
  await expect(
    picker.locator('[data-preset="sage"] header[data-header-layout="cover"]'),
  ).toBeVisible();
  await sage.click();
  await expect(sage).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "Tạo trang", exact: true }).click();
  await expect(page).toHaveURL(e2eBaseUrl + workspaceUrl("bio", slug));

  const preview = page.getByRole("region", { name: "Xem trước trang bio" });
  const starter = preview.locator('[data-preset="sage"][data-style="sage"]');
  await expect(
    starter.getByText("Dự án nổi bật", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    starter.locator('header[data-header-layout="cover"]'),
  ).toBeVisible();
});
