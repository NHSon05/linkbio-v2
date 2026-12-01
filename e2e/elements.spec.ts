import { expect, test, type Page } from "@playwright/test";
import { createUser, save, signUpAndCreatePage } from "./helpers";

const TEXT = "Đoạn E2E";
const BUTTON = "Nút E2E";
const LINK = "https://example.com/e2e";

/** Card ids in list order. */
const order = (page: Page) =>
  page
    .getByRole("list", { name: "Các phần tử của trang" })
    .locator(":scope > li[data-element-id]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-element-id")));

const card = (page: Page, id: string) =>
  page.locator(`li[data-element-id="${id}"]`);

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

/** Adds `type` through the "+ Thêm" picker; the new card is first and its title input has focus. */
async function add(page: Page, type: string) {
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Thêm phần tử" });
  await picker.getByRole("button", { name: type, exact: true }).click();
  await expect(picker).toBeHidden();
  const [id] = await order(page);
  expect(id).toMatch(/^el-[0-9a-f]{12}$/);
  return id!;
}

// V2-57/58, Linktree-style editor: add from the picker, edit the title and link in place, reorder with the keyboard
// (drag handle) and the move buttons, hide with the switch, save, reload: order and visibility persist and the
// preview draws the same order.
test("element list: add, edit in place, reorder, hide, persist", async ({
  page,
}) => {
  const owner = await createUser("el");
  await signUpAndCreatePage(page, owner);

  // A link button: the picker inserts it at the top and opens its title for editing.
  const buttonId = await add(page, "Nút liên kết");
  const title = page.getByLabel("Chữ trên nút", { exact: true });
  await expect(title).toBeFocused();
  await title.fill(BUTTON);
  await title.press("Enter");
  const titleButton = card(page, buttonId).getByRole("button", {
    name: "Sửa Chữ trên nút",
    exact: true,
  });
  await expect(titleButton).toHaveText(BUTTON);
  await expect(titleButton).toBeFocused();

  // The link, in place: an unsafe URL is refused with an inline error, then a valid one is kept.
  await card(page, buttonId)
    .getByRole("button", { name: "Sửa Liên kết", exact: true })
    .click();
  // Scoped to the card: the "Liên kết" tab panel has the same name.
  const link = card(page, buttonId).getByLabel("Liên kết", { exact: true });
  await link.fill("javascript:alert(1)");
  await link.press("Enter");
  await expect(
    card(page, buttonId).getByText(/Chỉ dùng liên kết http\(s\)/),
  ).toBeVisible();
  await link.fill(LINK);
  await link.press("Enter");
  await expect(
    card(page, buttonId).getByRole("button", {
      name: "Sửa Liên kết",
      exact: true,
    }),
  ).toHaveText(LINK);

  // A text block goes on top of the button.
  const textId = await add(page, "Đoạn văn");
  const content = page.getByLabel("Nội dung", { exact: true });
  await expect(content).toBeFocused();
  await content.fill(TEXT);
  await content.press("Enter");

  const added = await order(page);
  expect(added.slice(0, 2)).toEqual([textId, buttonId]);
  await expect.poll(() => previewBefore(page, TEXT, BUTTON)).toBe(true);

  // Keyboard: pick the text up by its handle, move it down one place, drop it.
  const n = added.length;
  const handle = page.getByRole("button", { name: `Kéo để sắp xếp ${TEXT}` });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã nhấc ${TEXT}, vị trí 1 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  // dnd-kit's KeyboardSensor adds its keydown listener in a setTimeout(0) at pickup, and Chrome runs queued
  // input before timers: let one timer task run so the arrow key isn't sent before the listener exists.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 0)));
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByText(`${TEXT} đang ở vị trí 2 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã thả ${TEXT} vào vị trí 2 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  expect((await order(page)).slice(0, 2)).toEqual([buttonId, textId]);
  await expect.poll(() => previewBefore(page, BUTTON, TEXT)).toBe(true);

  // Drag the button back below the text with the keyboard (cards have no up/down arrows).
  await page.getByRole("button", { name: `Kéo để sắp xếp ${BUTTON}` }).focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã nhấc ${BUTTON}, vị trí 1 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 0)));
  await page.keyboard.press("ArrowDown");
  // Wait for the move to register before dropping, as the first drag does.
  await expect(
    page.getByText(`${BUTTON} đang ở vị trí 2 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  await page.keyboard.press("Space");
  await expect(
    page.getByText(`Đã thả ${BUTTON} vào vị trí 2 trên ${n}.`, { exact: true }),
  ).toBeAttached();
  const moved = await order(page);
  expect(moved).toEqual(added);
  await expect.poll(() => previewBefore(page, TEXT, BUTTON)).toBe(true);

  // Hide the text with its switch: it leaves the preview but keeps its place.
  const visible = page.getByRole("switch", {
    name: `Hiện/Ẩn ${TEXT}`,
    exact: true,
  });
  await expect(visible).toBeChecked();
  await visible.click();
  await expect(visible).not.toBeChecked();
  await save(page);
  await page.reload();
  // evaluateAll doesn't wait, and the list renders after the reload settles.
  await expect.poll(() => order(page)).toEqual(moved);
  await expect(visible).not.toBeChecked();
  await expect(
    card(page, buttonId).getByRole("button", {
      name: "Sửa Liên kết",
      exact: true,
    }),
  ).toHaveText(LINK);
  await expect
    .poll(() =>
      page
        .getByRole("region", { name: "Xem trước trang bio" })
        .getByText(TEXT, { exact: true })
        .count(),
    )
    .toBe(0);

  await visible.click();
  await expect.poll(() => previewBefore(page, TEXT, BUTTON)).toBe(true);
});
