"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type FormEvent,
} from "react";
import {
  Copy,
  Link2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { ProductSchema, type Product } from "@/lib/schemas/site";
import type { ProductMetadata } from "@/lib/product-metadata";
import { addElement } from "@/lib/elements/list";
import { flatElements } from "@/lib/schemas/page-v2";
import type { PageView } from "@/lib/schemas/to-v2";
import { ImageField } from "./image-field";
import {
  assignProduct,
  catalogFor,
  CategoryChecks,
  CategoryManager,
  removeProduct,
} from "./categories";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/dashboard/panel";
import { Button } from "@/components/ui/button";
import { BrandLoading } from "@/components/brand-loading";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Applies an edit to a copy of the current v2 draft (editor.tsx). */
export type UpdateDraft = (change: (draft: PageView) => void) => void;
type ProductLinkField = "url" | "affiliateUrl";

function pastedProductUrl(event: ClipboardEvent<HTMLInputElement>) {
  const url = event.clipboardData.getData("text").trim();
  if (!ProductSchema.shape.url.safeParse(url).success) return;
  event.preventDefault();
  return url;
}

export function ProductThumb({
  product,
  landingUrl,
}: {
  product: Product;
  landingUrl: string;
}) {
  let image: URL | undefined;
  try {
    if (product.image) image = new URL(product.image, landingUrl);
  } catch {
    /* Ảnh cũ có thể thiếu URL hợp lệ. */
  }
  return (
    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
      {image && ["http:", "https:"].includes(image.protocol) ? (
        /* eslint-disable-next-line @next/next/no-img-element -- Ảnh sản phẩm từ nhiều nhà bán hàng. */
        <img alt="" className="size-full object-cover" src={image.href} />
      ) : (
        <ShoppingBag size={18} />
      )}
    </span>
  );
}

export function attachProduct(
  site: PageView,
  product: Product,
  collectionId: string,
) {
  const catalog = structuredClone(catalogFor(site));
  site.catalog = catalog;
  const index = catalog.products.findIndex((p) => p.id === product.id);
  if (index >= 0) {
    catalog.products[index] = product;
    return;
  }
  catalog.products.unshift(product);
  let collection = catalog.collections.find((c) => c.id === collectionId);
  if (!collection) {
    collection = {
      id: crypto.randomUUID(),
      name: "Sản phẩm của tôi",
      items: [],
    };
    catalog.collections.push(collection);
  }
  collection.items.unshift(product.id);
  // The first product also adds a product grid at the end, so it shows on the page.
  // The grid may sit inside a collection: look at children too, or every product adds another grid.
  if (!flatElements(site.elements).some((el) => el.type === "product-grid")) {
    const { list, id } = addElement(site.elements, "product-grid");
    site.elements = list.map((el) =>
      el.id === id && el.type === "product-grid"
        ? { ...el, props: { title: "Sản phẩm affiliate" } }
        : el,
    );
  }
}

export function ProductManager({
  site,
  update,
  locked,
  landingUrl,
}: {
  site: PageView;
  update: UpdateDraft;
  locked: boolean;
  landingUrl: string;
}) {
  const catalog = catalogFor(site);
  const [filter, setFilter] = useState("");
  const [link, setLink] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const collection = catalog.collections.find((c) => c.id === collectionId);
  const shown = catalog.products.filter((p) => p.visible !== false).length;
  const [modal, setModal] = useState<{
    mode: "add" | "detail" | "edit" | "delete";
    product: Product;
    metadata?: {
      field: ProductLinkField;
      pending: boolean;
    };
    suggestions?: Partial<Record<ProductLinkField, ProductMetadata>>;
    title?: string;
  } | null>(null);
  const [error, setError] = useState("");
  const lookup = useRef<AbortController>(null);
  const preferredField = modal?.metadata?.field ?? "url";
  const preferred = modal?.suggestions?.[preferredField];
  const fallback =
    modal?.suggestions?.[preferredField === "url" ? "affiliateUrl" : "url"];
  const suggestedTitle = preferred?.title ?? fallback?.title;
  const suggestedImage = preferred?.image ?? fallback?.image;
  const title = modal?.title ?? suggestedTitle ?? modal?.product.title ?? "";
  const loadingMetadata = modal?.metadata?.pending ?? false;
  const waitingForTitle = loadingMetadata && !title.trim();
  const cancelLookup = useCallback(() => {
    lookup.current?.abort();
    lookup.current = null;
  }, []);
  useEffect(() => cancelLookup, [cancelLookup]);
  const visible = catalog.products.filter(
    (p) =>
      (!collection || collection.items.includes(p.id)) &&
      p.title
        .toLocaleLowerCase("vi")
        .includes(filter.trim().toLocaleLowerCase("vi")),
  );
  const close = () => {
    cancelLookup();
    setModal(null);
    setError("");
  };
  function changeProductLink(field: ProductLinkField, url: string) {
    if (modal?.metadata?.field === field) cancelLookup();
    setModal(
      (current) =>
        current && {
          ...current,
          product: { ...current.product, [field]: url },
          suggestions: { ...current.suggestions, [field]: undefined },
          metadata:
            current.metadata?.field === field ? undefined : current.metadata,
        },
    );
  }
  async function autofill(
    id: string,
    url: string,
    field: ProductLinkField = "url",
  ) {
    cancelLookup();
    const controller = new AbortController();
    lookup.current = controller;
    setModal((current) =>
      current?.mode === "add" && current.product.id === id
        ? {
            ...current,
            product: { ...current.product, [field]: url },
            metadata: { field, pending: true },
            suggestions:
              current.product[field]?.trim() === url
                ? current.suggestions
                : { ...current.suggestions, [field]: undefined },
          }
        : current,
    );
    let result: ProductMetadata = {};
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch("/api/v1/products/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        signal: controller.signal,
      });
      if (response.ok) result = (await response.json()).data ?? {};
    } catch {
      // The title and image can still be entered manually.
    } finally {
      clearTimeout(timeout);
    }
    if (lookup.current === controller) {
      lookup.current = null;
      setModal((current) =>
        current?.mode === "add" &&
        current.product.id === id &&
        current.product[field] === url
          ? {
              ...current,
              metadata: { field, pending: false },
              suggestions: {
                ...current.suggestions,
                [field]: {
                  title: result.title ?? current.suggestions?.[field]?.title,
                  image: result.image ?? current.suggestions?.[field]?.image,
                },
              },
            }
          : current,
      );
    }
  }
  function lookupOnBlur(event: FocusEvent<HTMLInputElement>) {
    if (modal?.mode !== "add" || loadingMetadata || modal.suggestions?.url)
      return;
    const { currentTarget, relatedTarget } = event;
    // Inserting the loader during blur can move the button before its click.
    if (
      title.trim() &&
      relatedTarget instanceof HTMLButtonElement &&
      relatedTarget.type === "submit" &&
      relatedTarget.form === currentTarget.form
    )
      return;
    const url = currentTarget.value.trim();
    if (ProductSchema.shape.url.safeParse(url).success)
      void autofill(modal.product.id, url);
  }
  function lookupOnPaste(
    field: ProductLinkField,
    event: ClipboardEvent<HTMLInputElement>,
  ) {
    if (modal?.mode !== "add") return;
    const url = pastedProductUrl(event);
    if (url) void autofill(modal.product.id, url, field);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!modal || locked || waitingForTitle) return;
    const form = new FormData(e.currentTarget);
    const field = (k: string) => String(form.get(k) || "").trim();
    const affiliateUrl = field("affiliateUrl");
    const parsed = ProductSchema.safeParse({
      ...modal.product,
      title: field("title"),
      url: field("url") || (modal.mode === "add" ? affiliateUrl : ""),
      affiliateUrl: affiliateUrl || undefined,
      image: field("image") || undefined,
      visible: field("visible") === "yes",
    });
    if (!parsed.success || !parsed.data.title) {
      setError("Nhập tên sản phẩm và đường dẫn HTTP hoặc HTTPS hợp lệ.");
      return;
    }
    const categoryIds = form.getAll("categories").map(String);
    update((d) => {
      attachProduct(d, parsed.data, field("collection"));
      assignProduct(d, parsed.data.id, categoryIds);
    });
    if (modal.mode === "add") setLink("");
    close();
  }
  function remove() {
    if (!modal || locked) return;
    const id = modal.product.id;
    update((d) => removeProduct(d, id));
    close();
  }
  function startAdd(url: string) {
    if (locked) return;
    const id = crypto.randomUUID();
    setModal({
      mode: "add",
      product: { id, url, title: "" },
    });
    if (url) void autofill(id, url);
  }
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "Sản phẩm", count: catalog.products.length },
          { label: "Đang hiển thị", count: shown },
          { label: "Đã ẩn", count: catalog.products.length - shown },
          { label: "Bộ sưu tập", count: catalog.collections.length },
        ].map(({ label, count }, i) => (
          <Card
            key={label}
            className={
              "gap-2 rounded-lg px-4 py-4 " +
              (i === 0 ? "bg-olive text-ink" : "")
            }
          >
            <span className="text-xs">{label}</span>
            <strong className="text-3xl leading-none font-medium tabular-nums">
              {count}
            </strong>
          </Card>
        ))}
      </div>
      {!locked && (
        <Panel title="Thêm từ liên kết">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              startAdd(link.trim());
            }}
            className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2 sm:rounded-full"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card">
              <Link2 size={16} />
            </span>
            <Input
              type="url"
              pattern="https?://.+"
              aria-label="Đường dẫn sản phẩm"
              placeholder="Dán liên kết sản phẩm…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              onPaste={(event) => {
                const url = pastedProductUrl(event);
                if (!url) return;
                setLink(url);
                startAdd(url);
              }}
              className="min-w-24 flex-1 rounded-full border-0 bg-transparent px-1"
            />
            <Button type="submit">
              <Plus />
              Thêm sản phẩm
            </Button>
          </form>
        </Panel>
      )}
      <Panel title="Danh sách sản phẩm">
        <div
          aria-label="Lọc theo bộ sưu tập"
          className="mb-3 flex flex-wrap gap-1.5"
        >
          <Button
            variant={!collection ? "default" : "secondary"}
            size="sm"
            aria-pressed={!collection}
            onClick={() => setCollectionId("")}
          >
            Tất cả · {catalog.products.length}
          </Button>
          {catalog.collections.map((c) => (
            <Button
              key={c.id}
              variant={collectionId === c.id ? "default" : "secondary"}
              size="sm"
              aria-pressed={collectionId === c.id}
              onClick={() => setCollectionId(c.id)}
            >
              {c.name} · {c.items.length}
            </Button>
          ))}
        </div>
        <Input
          type="search"
          aria-label="Tìm sản phẩm"
          placeholder="Tìm theo tên sản phẩm…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="mb-3 rounded-full"
        />
        <ul className="grid gap-3">
          {visible.map((p) => (
            <li
              key={p.id}
              aria-label={p.title}
              className="flex min-w-0 items-center gap-1 rounded-lg bg-muted p-2"
            >
              <Button
                variant="ghost"
                className="h-auto min-w-0 flex-1 justify-start gap-3 rounded-md p-0 text-left"
                onClick={() => setModal({ mode: "detail", product: p })}
              >
                <ProductThumb product={p} landingUrl={landingUrl} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {p.title}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge variant="outline" className="max-w-32 bg-card">
                      {new URL(p.url).hostname.replace(/^www\./, "")}
                    </Badge>
                    {p.visible === false && " · Đã ẩn"}
                  </span>
                </span>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Sao chép liên kết"
                title="Sao chép liên kết"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      p.affiliateUrl || p.url,
                    );
                    toast.success("Đã sao chép liên kết.");
                  } catch {
                    toast.error("Không sao chép được liên kết.");
                  }
                }}
              >
                <Copy />
              </Button>
              {!locked && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    p.visible === false ? "Hiện sản phẩm" : "Ẩn sản phẩm"
                  }
                  title={p.visible === false ? "Hiện sản phẩm" : "Ẩn sản phẩm"}
                  onClick={() =>
                    update((d) => {
                      const db = structuredClone(catalogFor(d));
                      const item = db.products.find((item) => item.id === p.id);
                      if (item) item.visible = item.visible === false;
                      d.catalog = db;
                    })
                  }
                >
                  {p.visible === false ? <EyeOff /> : <Eye />}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!visible.length && (
          <p className="py-7 text-center text-sm text-muted-foreground">
            {filter || collection
              ? "Không có sản phẩm phù hợp."
              : "Chưa có sản phẩm affiliate."}
          </p>
        )}
      </Panel>
      <CategoryManager site={site} update={update} locked={locked} />
      <Dialog
        open={!!modal}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {modal && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {modal.mode === "detail"
                    ? modal.product.title
                    : modal.mode === "add"
                      ? "Thêm sản phẩm"
                      : modal.mode === "edit"
                        ? "Sửa sản phẩm"
                        : "Xóa sản phẩm?"}
                </DialogTitle>
              </DialogHeader>
              {modal.mode === "detail" ? (
                <>
                  <DialogBody>
                    <div className="flex items-center gap-3">
                      <ProductThumb
                        product={modal.product}
                        landingUrl={landingUrl}
                      />
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {modal.product.visible === false
                            ? "Đã ẩn"
                            : "Hiển thị"}
                        </p>
                      </div>
                    </div>
                    <dl className="grid gap-2 text-sm">
                      {[
                        ["Liên kết sản phẩm", modal.product.url],
                        ["Liên kết affiliate", modal.product.affiliateUrl],
                      ].map(
                        ([label, url]) =>
                          url && (
                            <div key={label}>
                              <dt className="text-muted-foreground">{label}</dt>
                              <dd>
                                <a
                                  className="break-all underline"
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {url}
                                </a>
                              </dd>
                            </div>
                          ),
                      )}
                    </dl>
                  </DialogBody>
                  {!locked && (
                    <DialogFooter>
                      <Button
                        variant="destructive"
                        onClick={() => setModal({ ...modal, mode: "delete" })}
                      >
                        <Trash2 />
                        Xóa sản phẩm
                      </Button>
                      <Button
                        onClick={() => setModal({ ...modal, mode: "edit" })}
                      >
                        <Pencil />
                        Sửa sản phẩm
                      </Button>
                    </DialogFooter>
                  )}
                </>
              ) : modal.mode === "delete" ? (
                <>
                  <DialogBody>
                    <p>{modal.product.title}</p>
                  </DialogBody>
                  <DialogFooter>
                    <Button variant="outline" onClick={close}>
                      Hủy
                    </Button>
                    <Button variant="destructive" onClick={remove}>
                      Xác nhận xóa
                    </Button>
                  </DialogFooter>
                </>
              ) : (
                <DialogForm onSubmit={submit}>
                  <DialogBody>
                    {loadingMetadata && (
                      <BrandLoading
                        label="Đang lấy tên và ảnh sản phẩm…"
                        className="rounded-md bg-muted px-3 py-2"
                      />
                    )}
                    {modal.metadata &&
                      !loadingMetadata &&
                      !(suggestedTitle && suggestedImage) && (
                        <p
                          role="status"
                          className="text-sm text-muted-foreground"
                        >
                          Bạn có thể nhập thủ công thông tin còn thiếu.
                        </p>
                      )}
                    <div className="grid gap-1.5">
                      <Label htmlFor="product-title">Tên sản phẩm</Label>
                      <Input
                        id="product-title"
                        name="title"
                        value={title}
                        onChange={(event) => {
                          const title = event.target.value;
                          setModal(
                            (current) => current && { ...current, title },
                          );
                        }}
                        required
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="product-url">Liên kết sản phẩm</Label>
                      <Input
                        id="product-url"
                        name="url"
                        type="url"
                        value={modal.product.url}
                        onChange={(event) =>
                          changeProductLink("url", event.target.value)
                        }
                        onBlur={lookupOnBlur}
                        onPaste={(event) => lookupOnPaste("url", event)}
                        required={
                          modal.mode !== "add" ||
                          !modal.product.affiliateUrl?.trim()
                        }
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="product-affiliateUrl">
                        Liên kết affiliate
                      </Label>
                      <Input
                        id="product-affiliateUrl"
                        name="affiliateUrl"
                        type="url"
                        value={modal.product.affiliateUrl ?? ""}
                        onChange={(event) =>
                          changeProductLink("affiliateUrl", event.target.value)
                        }
                        onPaste={(event) =>
                          lookupOnPaste("affiliateUrl", event)
                        }
                      />
                    </div>
                    <ProductImage
                      product={modal.product}
                      landingUrl={landingUrl}
                      suggestion={suggestedImage}
                    />
                    <div className="flex flex-wrap gap-3">
                      <Select
                        name="visible"
                        defaultValue={
                          modal.product.visible === false ? "no" : "yes"
                        }
                      >
                        <SelectTrigger aria-label="Hiển thị sản phẩm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="yes">Hiển thị</SelectItem>
                          <SelectItem value="no">Ẩn sản phẩm</SelectItem>
                        </SelectContent>
                      </Select>
                      {modal.mode === "add" && !!catalog.collections.length && (
                        <Select
                          name="collection"
                          defaultValue={
                            collection?.id ?? catalog.collections[0].id
                          }
                        >
                          <SelectTrigger aria-label="Bộ sưu tập">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {catalog.collections.map((c) => (
                              <SelectItem value={c.id} key={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                    <CategoryChecks
                      categories={catalog.categories}
                      productId={modal.product.id}
                    />
                    {error && (
                      <p role="alert" className="text-sm text-destructive">
                        {error}
                      </p>
                    )}
                  </DialogBody>
                  <DialogFooter>
                    <Button variant="outline" type="button" onClick={close}>
                      Hủy
                    </Button>
                    <Button type="submit" disabled={locked || waitingForTitle}>
                      {modal.mode === "add"
                        ? "Thêm vào bản nháp"
                        : "Cập nhật bản nháp"}
                    </Button>
                  </DialogFooter>
                </DialogForm>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Use the suggestion until the user types or uploads their own image. */
function ProductImage({
  product,
  landingUrl,
  suggestion,
}: {
  product: Product;
  landingUrl: string;
  suggestion?: string;
}) {
  const [edited, setEdited] = useState<string>();
  const image = edited ?? suggestion ?? product.image ?? "";
  return (
    <>
      <ImageField
        id="product-image"
        label="Ảnh sản phẩm"
        value={image}
        onChange={setEdited}
      />
      <input type="hidden" name="image" value={image} />
      {ProductSchema.shape.url.safeParse(image).success && (
        <ProductThumb product={{ ...product, image }} landingUrl={landingUrl} />
      )}
    </>
  );
}
