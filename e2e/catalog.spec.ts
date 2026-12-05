import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createUser,
  expectPublicHeading,
  expectRedirect,
  fetchOnce,
  setProfileName,
  publish,
  save,
  signUpAndCreatePage,
  uid,
  visit,
  editorUrl,
  openPageSettings,
} from "./helpers";

const TITLE = "Catalog Shop";
const PRODUCT = "MacBook Air M4";
const PRODUCT_URL = "https://example.com/macbook-air-m4";
const PRODUCT_IMAGE = "https://example.com/macbook-air-m4.jpg";

function pasteLink(field: Locator, url: string) {
  return field.evaluate((input, link) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", link);
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  }, url);
}

/** Adds a category, or a subcategory of `parent`, and checks the slug pre-filled from the name. */
async function addCategory(
  page: Page,
  name: string,
  path: string,
  { parent, cover }: { parent?: string; cover?: string } = {},
) {
  if (parent)
    await page
      .getByRole("list", { name: "Danh sách danh mục" })
      .getByRole("button", { name: `Thêm danh mục con vào ${parent}` })
      .click();
  else
    await page
      .getByRole("button", { name: "Thêm danh mục", exact: true })
      .click();
  const dialog = page.getByRole("dialog", {
    name: parent ? "Thêm danh mục con" : "Thêm danh mục",
    exact: true,
  });
  await dialog.getByLabel("Tên danh mục").fill(name);
  if (cover) {
    await dialog.getByLabel("Ảnh bìa danh mục", { exact: true }).fill(cover);
  }
  await expect(dialog.getByLabel("Slug danh mục")).toHaveValue(
    path.split("/").pop()!,
  );
  await expect(dialog.locator("#category-path")).toHaveText(`Địa chỉ: ${path}`);
  await dialog
    .getByRole("button", { name: "Thêm vào bản nháp", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

/** Client navigations keep the document, so the address and the view's h1 are checked together. */
async function expectView(page: Page, path: string, heading: string) {
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(
    page.getByRole("heading", { level: 1, name: heading, exact: true }),
  ).toBeVisible();
}

// Same as rename() in redirects.spec.ts.
async function rename(page: Page, to: string) {
  await page.goto(editorUrl(page, "slug"));
  const settings = await openPageSettings(page);
  await settings.getByLabel("Slug", { exact: true }).fill(to);
  await expect(settings.locator("#page-slug-status")).toHaveText(
    "Slug còn trống.",
  );
  await settings.getByRole("button", { name: "Đổi slug", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${to}/design$`));
  const updated = await openPageSettings(page);
  await expect(updated.getByLabel("Slug", { exact: true })).toHaveValue(to);
  await page.keyboard.press("Escape");
}

test("adding from an affiliate link shows the loader and fills the product", async ({
  page,
}) => {
  await signUpAndCreatePage(page, await createUser("affiliate-autofill"));
  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  const affiliateUrl = "https://example.com/r/macbook-air-m4";
  let finishLookup!: () => void;
  const pending = new Promise<void>((resolve) => {
    finishLookup = resolve;
  });
  await page.route("**/api/v1/products/metadata", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ url: affiliateUrl });
    await pending;
    await route.fulfill({
      json: { data: { title: PRODUCT, image: PRODUCT_IMAGE } },
    });
  });

  await page
    .getByRole("button", { name: "Thêm sản phẩm", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Thêm sản phẩm",
    exact: true,
  });
  const loader = dialog
    .getByRole("status")
    .filter({ hasText: "Đang lấy tên và ảnh sản phẩm" });
  const submit = dialog.getByRole("button", {
    name: "Thêm vào bản nháp",
    exact: true,
  });
  try {
    await pasteLink(
      dialog.getByLabel("Liên kết affiliate", { exact: true }),
      affiliateUrl,
    );
    await expect(loader).toBeVisible();
    await expect(submit).toBeDisabled();
  } finally {
    finishLookup();
  }
  await expect(loader).toBeHidden();
  await expect(dialog.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
    PRODUCT,
  );
  await expect(dialog.getByLabel("Ảnh sản phẩm", { exact: true })).toHaveValue(
    PRODUCT_IMAGE,
  );
  await submit.click();
  await expect(dialog).toBeHidden();
});

test("keeps product metadata when the affiliate lookup is incomplete or fails", async ({
  page,
}) => {
  await signUpAndCreatePage(page, await createUser("affiliate-fallback"));
  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  const partialUrl = "https://example.com/affiliate-partial";
  const unavailableUrl = "https://example.com/affiliate-unavailable";
  await page.route("**/api/v1/products/metadata", (route) => {
    const { url } = route.request().postDataJSON();
    if (url === PRODUCT_URL)
      return route.fulfill({
        json: { data: { title: PRODUCT, image: PRODUCT_IMAGE } },
      });
    if (url === partialUrl)
      return route.fulfill({ json: { data: { title: "MacBook Air" } } });
    expect(url).toBe(unavailableUrl);
    return route.fulfill({ status: 503, json: { error: {} } });
  });

  await pasteLink(page.getByLabel("Đường dẫn sản phẩm"), PRODUCT_URL);
  const dialog = page.getByRole("dialog", {
    name: "Thêm sản phẩm",
    exact: true,
  });
  const title = dialog.getByLabel("Tên sản phẩm", { exact: true });
  const image = dialog.getByLabel("Ảnh sản phẩm", { exact: true });
  const affiliate = dialog.getByLabel("Liên kết affiliate", { exact: true });
  await expect(title).toHaveValue(PRODUCT);
  await expect(image).toHaveValue(PRODUCT_IMAGE);

  await pasteLink(affiliate, partialUrl);
  await expect(title).toHaveValue("MacBook Air");
  await expect(image).toHaveValue(PRODUCT_IMAGE);

  const failed = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/products/metadata") &&
      response.request().postDataJSON()?.url === unavailableUrl &&
      response.status() === 503,
  );
  await pasteLink(affiliate, unavailableUrl);
  await failed;
  await expect(dialog.getByText("Đang lấy tên và ảnh sản phẩm…")).toBeHidden();
  await expect(title).toHaveValue(PRODUCT);
  await expect(image).toHaveValue(PRODUCT_IMAGE);
});

test("adds a manually entered product on the first click while the URL field is focused", async ({
  page,
}) => {
  await signUpAndCreatePage(page, await createUser("manual-product"));
  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  let releaseLookup!: () => void;
  const pending = new Promise<void>((resolve) => {
    releaseLookup = resolve;
  });
  await page.route("**/api/v1/products/metadata", async (route) => {
    await pending;
    await route.abort().catch(() => {}); // Saving may already have aborted this request.
  });
  await page
    .getByRole("button", { name: "Thêm sản phẩm", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Thêm sản phẩm",
    exact: true,
  });
  const manualTitle = "Tên nhập thủ công";
  await dialog.getByLabel("Tên sản phẩm", { exact: true }).fill(manualTitle);
  await dialog.getByLabel("Ảnh sản phẩm", { exact: true }).fill(PRODUCT_IMAGE);
  await dialog
    .getByLabel("Liên kết sản phẩm", { exact: true })
    .fill(PRODUCT_URL);
  try {
    await dialog
      .getByRole("button", { name: "Thêm vào bản nháp", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(manualTitle, { exact: true })).toBeVisible();
  } finally {
    releaseLookup();
  }
});

// V2-30c / V2-31b / V2-31c: categories built in the Products workspace survive save and reload, then serve
// /{slug}/{category}[/{subcategory}] after publish, with breadcrumbs, history, 404s and 308s.
test("catalog categories persist in the editor and serve public routes", async ({
  browser,
  request,
}) => {
  test.slow(); // One flow from sign-up to rename; each step needs the previous one.
  const owner = await createUser("cat");
  const slug = `shop-${uid()}`;
  const root = `/${slug}`;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  await test.step("owner builds a category tree and assigns a product", async () => {
    await signUpAndCreatePage(page, owner, slug);
    await setProfileName(page, TITLE);
    // The Shop tab preserves the unsaved title and the current Linktree ID.
    await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
    await expect(page).toHaveURL(/\/content$/);
    await expect(
      page.getByRole("tab", { name: "Cửa hàng", exact: true }),
    ).toHaveAttribute("aria-selected", "true");

    await addCategory(page, "Laptop", `${root}/laptop`);
    await addCategory(page, "MacBook", `${root}/laptop/macbook`, {
      parent: "Laptop",
    });

    let lookups = 0;
    await page.route("**/api/v1/products/metadata", async (route) => {
      lookups++;
      expect(route.request().postDataJSON()).toEqual({ url: PRODUCT_URL });
      await route.fulfill({
        json: { data: { title: PRODUCT, image: PRODUCT_IMAGE } },
      });
    });
    await pasteLink(page.getByLabel("Đường dẫn sản phẩm"), PRODUCT_URL);
    const add = page.getByRole("dialog", {
      name: "Thêm sản phẩm",
      exact: true,
    });
    await expect(
      add.getByLabel("Liên kết sản phẩm", { exact: true }),
    ).toHaveValue(PRODUCT_URL);
    await expect(add.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
      PRODUCT,
    );
    await expect(add.getByLabel("Ảnh sản phẩm", { exact: true })).toHaveValue(
      PRODUCT_IMAGE,
    );
    await add.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(add).toBeHidden();

    // Typing the URL into an empty dialog should also fill the title and image.
    await page.getByLabel("Đường dẫn sản phẩm").clear();
    await page
      .getByRole("button", { name: "Thêm sản phẩm", exact: true })
      .click();
    const productUrl = add.getByLabel("Liên kết sản phẩm", { exact: true });
    await productUrl.fill(PRODUCT_URL);
    await productUrl.press("Tab");
    await expect(add.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
      PRODUCT,
    );
    await expect(add.getByLabel("Ảnh sản phẩm", { exact: true })).toHaveValue(
      PRODUCT_IMAGE,
    );
    await expect(add.locator("img")).toHaveAttribute("src", PRODUCT_IMAGE);
    expect(lookups).toBe(2);

    const viewport = page.viewportSize();
    if (!viewport) throw new Error("Expected a browser viewport");
    await page.setViewportSize({ width: 375, height: 420 });
    const body = add.locator('[data-slot="dialog-body"]');
    const footer = add.locator('[data-slot="dialog-footer"]');
    await expect(body).toHaveCSS("overflow-y", "auto");
    await expect
      .poll(() =>
        body.evaluate((node) => node.scrollHeight > node.clientHeight),
      )
      .toBe(true);
    await expect(
      add.getByRole("heading", { name: "Thêm sản phẩm" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(footer).toBeInViewport({ ratio: 1 });
    await page.setViewportSize(viewport);

    await add
      .getByRole("group", { name: "Danh mục" })
      .getByRole("checkbox", { name: "Laptop / MacBook", exact: true })
      .check();
    await add
      .getByRole("button", { name: "Thêm vào bản nháp", exact: true })
      .click();
    await expect(add).toBeHidden();
    await save(page);
  });

  await test.step("the saved tree and assignment survive a reload", async () => {
    await page.reload();
    // The tab is not in the URL, so the reload opens on Liên kết.
    await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
    const laptop = page
      .getByRole("list", { name: "Danh sách danh mục" })
      .getByRole("listitem", { name: "Laptop", exact: true });
    await expect(
      laptop.getByRole("listitem", { name: "MacBook", exact: true }),
    ).toContainText(`${root}/laptop/macbook · 1 sản phẩm`);

    await page
      .getByRole("listitem", { name: PRODUCT, exact: true })
      .getByRole("button", { name: PRODUCT })
      .click();
    await page
      .getByRole("dialog", { name: PRODUCT, exact: true })
      .getByRole("button", { name: "Sửa sản phẩm", exact: true })
      .click();
    const edit = page.getByRole("dialog", {
      name: "Sửa sản phẩm",
      exact: true,
    });
    const checks = edit.getByRole("group", { name: "Danh mục" });
    await expect(edit.getByLabel("Ảnh sản phẩm", { exact: true })).toHaveValue(
      PRODUCT_IMAGE,
    );
    await expect(
      checks.getByRole("checkbox", { name: "Laptop / MacBook", exact: true }),
    ).toBeChecked();
    await expect(
      checks.getByRole("checkbox", { name: "Laptop", exact: true }),
    ).not.toBeChecked();
    await edit.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(edit).toBeHidden();
    await publish(page);
  });

  await test.step("direct links to categories answer 200", async () => {
    for (const path of [`${root}/laptop`, `${root}/laptop/macbook`])
      expect((await fetchOnce(request, path)).status(), path).toBe(200);
    await expectPublicHeading(browser, `${root}/laptop`, "Laptop");
  });

  await test.step("breadcrumbs, links and history move between views", async () => {
    const sub = `${root}/laptop/macbook`;
    const cat = `${root}/laptop`;
    const { visitor, response, close } = await visit(browser, sub);
    expect(response?.status()).toBe(200);
    await expectView(visitor, sub, "MacBook");
    await visitor.reload();
    await expectView(visitor, sub, "MacBook");

    const crumbs = visitor.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.getByRole("link")).toHaveText([
      TITLE,
      "Laptop",
      "MacBook",
    ]);
    await expect(
      crumbs.getByRole("link", { name: "MacBook", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    // Checked, never followed: it leaves the site.
    const card = visitor.getByRole("link", { name: PRODUCT, exact: true });
    await expect(card).toHaveAttribute("href", PRODUCT_URL);
    await expect(card).toHaveAttribute("target", "_blank");
    await expect(card).toHaveAttribute("rel", "noopener noreferrer nofollow");

    await crumbs.getByRole("link", { name: "Laptop", exact: true }).click();
    await expectView(visitor, cat, "Laptop");
    await expect(
      visitor
        .getByRole("navigation", { name: "Danh mục con" })
        .getByRole("link", { name: "MacBook", exact: true }),
    ).toHaveAttribute("href", sub);
    // A category also lists its subcategories' products.
    await expect(
      visitor.getByRole("link", { name: PRODUCT, exact: true }),
    ).toHaveAttribute("href", PRODUCT_URL);

    await crumbs.getByRole("link", { name: TITLE, exact: true }).click();
    await expectView(visitor, root, TITLE);
    // The shop block gives each category its own area with a "Xem tất cả" link, so the chip list is hidden.
    const categoryLink = visitor.getByRole("link", {
      name: "Xem tất cả Laptop",
      exact: true,
    });
    await expect(categoryLink).toHaveAttribute("href", cat);
    await expect(
      visitor.getByRole("navigation", { name: "Danh mục", exact: true }),
    ).toHaveCount(0);

    await visitor.goBack();
    await expectView(visitor, cat, "Laptop");
    await visitor.goBack();
    await expectView(visitor, sub, "MacBook");
    await visitor.goForward();
    await expectView(visitor, cat, "Laptop");
    await visitor.goForward();
    await expectView(visitor, root, TITLE);
    await categoryLink.click();
    await expectView(visitor, cat, "Laptop");
    await close();
  });

  await test.step("unknown or malformed categories answer 404", async () => {
    // "/Laptop": category slugs are lowercase, so the proxy rejects it before the route streams a 200.
    for (const path of [
      `${root}/unknown`,
      `${root}/laptop/unknown`,
      `${root}/Laptop`,
    ]) {
      expect((await fetchOnce(request, path)).status(), path).toBe(404);
      const { visitor, response, close } = await visit(browser, path);
      expect(response?.status(), path).toBe(404);
      await expect(
        visitor.getByText("This page could not be found."),
      ).toBeVisible();
      await close();
    }
  });

  await test.step("old addresses answer 308 and keep the category part", async () => {
    const moved = `moved-${uid()}`;
    await rename(page, moved);
    await expectRedirect(request, `${root}/laptop`, `/${moved}/laptop`);
    await expectRedirect(
      request,
      `${root}/laptop/macbook`,
      `/${moved}/laptop/macbook`,
    );
    await expectRedirect(request, root, `/${moved}`);
    await expectPublicHeading(browser, `/${moved}/laptop/macbook`, "MacBook");
  });

  await ctx.close();
});

test("catalog carousel publishes custom covers and scrolls between category links", async ({
  page,
  browser,
}) => {
  const owner = await createUser("carousel");
  const slug = `carousel-${uid()}`;
  await signUpAndCreatePage(page, owner, slug);
  await page.getByRole("tab", { name: "Cửa hàng", exact: true }).click();
  const cover = new URL("/img/mug.svg", page.url()).href;
  await addCategory(page, "Nhà bếp", `/${slug}/nha-bep`, { cover });
  await addCategory(page, "Đồ điện", `/${slug}/do-dien`);
  await addCategory(page, "Phòng khách", `/${slug}/phong-khach`);
  await addCategory(page, "Túi xách", `/${slug}/tui-xach`);

  await page.getByRole("tab", { name: "Liên kết", exact: true }).click();
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Thêm phần tử" })
    .getByRole("button", { name: "Danh mục", exact: true })
    .click();
  const catalog = page.locator("li[data-element-id]").filter({
    has: page.getByRole("button", { name: "Xóa Danh mục", exact: true }),
  });
  await catalog.getByRole("button", { name: "Thêm tùy chọn" }).click();
  await catalog.getByLabel("Kiểu hiển thị danh mục").click();
  await page.getByRole("option", { name: "Carousel ảnh bìa" }).click();
  await save(page);
  await publish(page);

  const { visitor, close } = await visit(browser, `/${slug}`);
  await visitor.setViewportSize({ width: 375, height: 700 });
  await visitor.emulateMedia({ reducedMotion: "reduce" });
  const categories = visitor.getByRole("navigation", {
    name: "Danh mục",
    exact: true,
  });
  const category = categories.getByRole("link", {
    name: "Nhà bếp",
    exact: true,
  });
  await expect(category.locator("img")).toHaveAttribute("src", cover);
  const rail = categories.getByRole("list");
  await categories.getByRole("button", { name: "Danh mục tiếp theo" }).click();
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
  await categories.getByRole("button", { name: "Danh mục trước" }).click();
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeLessThanOrEqual(1);
  await category.click();
  await expectView(visitor, `/${slug}/nha-bep`, "Nhà bếp");
  await close();
});
