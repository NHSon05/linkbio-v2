"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

export type CategoryLink = {
  id: string;
  href: string;
  name: string;
  cover?: string;
};

export function CatalogCarousel({
  label,
  items,
}: {
  label: string;
  items: CategoryLink[];
}) {
  const id = useId();
  const rail = useRef<HTMLUListElement>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    const list = rail.current;
    if (!list) return;
    const updatePosition = () => {
      setCanGoBack(list.scrollLeft > 1);
      setCanGoForward(
        list.scrollWidth - list.clientWidth - list.scrollLeft > 1,
      );
    };
    updatePosition();
    list.addEventListener("scroll", updatePosition, { passive: true });
    const resize = new ResizeObserver(updatePosition);
    resize.observe(list);
    return () => {
      resize.disconnect();
      list.removeEventListener("scroll", updatePosition);
    };
  }, [items.length]);

  function move(direction: number) {
    const list = rail.current;
    const card = list?.firstElementChild;
    if (!list || !card) return;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    list.scrollBy({
      left: direction * (card.getBoundingClientRect().width + gap),
    });
  }

  const controls =
    "absolute top-[42%] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-background text-foreground shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:invisible";

  return (
    <nav aria-label={label} className="grid min-w-0 gap-3">
      <h2 className="text-base font-semibold">{label}</h2>
      <div className="relative min-w-0">
        <ul
          ref={rail}
          id={id}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-2 scrollbar-none motion-safe:scroll-smooth"
        >
          {items.map((item) => (
            <li
              key={item.id}
              className="w-[clamp(6.5rem,40%,13rem)] shrink-0 snap-start scroll-ml-1"
            >
              <Link
                href={item.href}
                prefetch={false}
                className="group grid gap-2 rounded-(--bio-radius) text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              >
                <span className="relative grid aspect-square place-items-center overflow-hidden rounded-(--bio-radius) bg-current/10">
                  {item.cover ? (
                    /* eslint-disable-next-line @next/next/no-img-element -- Category covers come from multiple image hosts. */
                    <img
                      src={item.cover}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 size-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-105"
                    />
                  ) : (
                    <ShoppingBag aria-hidden className="size-8 opacity-60" />
                  )}
                </span>
                <span className="line-clamp-2 min-w-0 text-sm font-medium">
                  {item.name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <button
          type="button"
          aria-label="Danh mục trước"
          aria-controls={id}
          disabled={!canGoBack}
          onClick={() => move(-1)}
          className={cn(controls, "left-1")}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          aria-label="Danh mục tiếp theo"
          aria-controls={id}
          disabled={!canGoForward}
          onClick={() => move(1)}
          className={cn(controls, "right-1")}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
    </nav>
  );
}
