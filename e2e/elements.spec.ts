import { expect, test, type Page } from "@playwright/test";
import { createUser, save, signUpAndCreatePage } from "./helpers";

const TEXT = "Đoạn E2E";
const BUTTON = "Nút E2E";

/** Element ids in list order. */
const order = (page: Page) =>
  page
    .getByRole("list", { name: "Các phần tử của trang" })
    .locator(":scope > li[data-element-id]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-element-id")));

/** Whether the preview draws `first` above `second` (document order). */
const previewBefore = (page: Page, first: string, second: string) =>
  page.getByRole("region", { name: "Xem trước trang bio" }).evaluate(
    (root, [a, b]) => {
      const find = (text: string) =>
        [...root.querySelectorAll("*")].find(
          (n) => n.children.length === 0 && n.textContent?.trim() === text,
        );
      const x = find(a);
      const y = find(b);
      return (
        !!x &&
        !!y &&
        !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    },
    [first, second],
  );

// V2-57/58: add elements from the library, reorder with the keyboard (drag handle) and with the buttons, save,
// reload: the order persists and the preview draws the same order.
test("element list: add, reorder by keyboard and buttons, persist", async ({
  page,
}) => {
  const owner = await createUser("el");
  await signUpAndCreatePage(page, owner);

  await page
    .getByRole("button", { name: "Thêm Nút liên kết", exact: true })
    .click();
  await page.getByLabel("Chữ trên nút").fill(BUTTON);
  await page
    .getByLabel("Liên kết", { exact: true })
    .fill("https://example.com/e2e");
  // Click-to-add inserts after the selected element (the button just added).
  await page
    .getByRole("button", { name: "Thêm Đoạn văn", exact: true })
    .click();
  await page.getByLabel("Nội dung", { exact: true }).fill(TEXT);

  const added = await order(page);
  expect(added.at(-2)).toMatch(/^el-[0-9a-f]{12}$/);
  expect(added.at(-1)).toMatch(/^el-[0-9a-f]{12}$/);
  await expect.poll(() => previewBefore(page, BUTTON, TEXT)).toBe(true);

  // Keyboard: pick the text up by its handle (its edit form is still open), move it up one place, drop it.
  const n = added.length;
  const handle = page.getByRole("button", { name: `Kéo để sắp xếp ${TEXT}` });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã nhấc ${TEXT}, vị trí ${n} trên ${n}.`, { exact: true }),
  ).toBeAttached();
  // dnd-kit's KeyboardSensor adds its keydown listener in a setTimeout(0) at pickup, and Chrome runs queued
  // input before timers: let one timer task run so the arrow key isn't sent before the listener exists.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 0)));
  await page.keyboard.press("ArrowUp");
  await expect(
    page.getByText(`${TEXT} đang ở vị trí ${n - 1} trên ${n}.`, {
      exact: true,
    }),
  ).toBeAttached();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã thả ${TEXT} vào vị trí ${n - 1} trên ${n}.`, {
      exact: true,
    }),
  ).toBeAttached();
  const keyed = await order(page);
  expect(keyed.slice(-2)).toEqual([added.at(-1), added.at(-2)]);
  await expect.poll(() => previewBefore(page, TEXT, BUTTON)).toBe(true);

  // Buttons: move the link button back above the text.
  await page
    .getByRole("button", { name: `Đưa ${BUTTON} lên`, exact: true })
    .click();
  const moved = await order(page);
  expect(moved.slice(-2)).toEqual(added.slice(-2));

  // Hide the text: it leaves the preview but keeps its place.
  await page.getByRole("button", { name: `Ẩn ${TEXT}`, exact: true }).click();
  await save(page);
  await page.reload();
  // evaluateAll doesn't wait, and the list renders after the reload settles.
  await expect.poll(() => order(page)).toEqual(moved);
  await expect(
    page.getByRole("button", { name: `Hiện ${TEXT}`, exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByRole("region", { name: "Xem trước trang bio" })
        .getByText(TEXT, { exact: true })
        .count(),
    )
    .toBe(0);

  await page.getByRole("button", { name: `Hiện ${TEXT}`, exact: true }).click();
  await expect.poll(() => previewBefore(page, BUTTON, TEXT)).toBe(true);
});
