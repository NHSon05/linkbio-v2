"use client";

import { useState } from "react";
import { headerLength, toggleVisible } from "@/lib/elements/list";
import type { PageView } from "@/lib/schemas/to-v2";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ElementList } from "./elements";
import { ProductManager, type UpdateDraft } from "./products";
import { ProfileHeader } from "./profile";

export type ContentTab = "links" | "shop";

/**
 * Linktree-style "Nội dung" page: the profile header with the social quick-add, then "Liên kết" (the element cards
 * and collections) | "Cửa hàng" (affiliate products and catalog categories). Switching tabs stays on the same URL
 * (no history entry); /dashboard/{slug}/shop only picks the tab the page opens on.
 */
export function ContentPage({
  draft,
  update,
  locked,
  landingUrl,
  tab: urlTab,
  selected,
  onSelect,
}: {
  draft: PageView;
  update: UpdateDraft;
  locked: boolean;
  landingUrl: string;
  /** The tab the URL asks for: /content or /shop. */
  tab: ContentTab;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [tab, setTab] = useState(urlTab);
  // The URL moved to the other tab (the sidebar, search, back/forward): follow it.
  const [seen, setSeen] = useState(urlTab);
  if (urlTab !== seen) {
    setSeen(urlTab);
    setTab(urlTab);
  }
  const list = draft.elements;
  const head = list.slice(0, headerLength(list));
  const social = head.find((e) => e.type === "social-links");
  return (
    <div className="grid min-w-0 gap-4">
      <fieldset disabled={locked} className="min-w-0" aria-label="Hồ sơ trang">
        <ProfileHeader
          draft={draft}
          update={update}
          locked={locked}
          social={social}
          onToggleSocial={() =>
            social &&
            update((d) => {
              d.elements = toggleVisible(d.elements, social.id);
            })
          }
          onFocus={() =>
            onSelect(head.find((e) => e.type === "profile")?.id ?? null)
          }
        />
      </fieldset>
      <Tabs value={tab} onValueChange={(v) => setTab(v as ContentTab)}>
        <TabsList
          variant="line"
          className="h-10! w-full justify-start border-b pb-0"
        >
          <TabsTrigger value="links" className="flex-none px-4 text-base">
            Liên kết
          </TabsTrigger>
          <TabsTrigger value="shop" className="flex-none px-4 text-base">
            Cửa hàng
          </TabsTrigger>
        </TabsList>
        <TabsContent value="links" className="mt-3">
          <fieldset
            disabled={locked}
            className="grid min-w-0 gap-4"
            aria-label="Nội dung trang"
          >
            <ElementList
              draft={draft}
              update={update}
              locked={locked}
              selected={selected}
              onSelect={onSelect}
            />
          </fieldset>
        </TabsContent>
        <TabsContent value="shop" className="mt-3">
          <ProductManager
            site={draft}
            update={update}
            locked={locked}
            landingUrl={landingUrl}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
