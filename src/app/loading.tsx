import { BrandLoading } from "@/components/brand-loading";
import { PageTransition } from "@/components/page-transition";

export default function Loading() {
  return (
    <PageTransition>
      <BrandLoading
        label="Đang tải trang…"
        className="min-h-dvh flex-col justify-center gap-3 px-4"
        iconClassName="size-16 rounded-2xl [&_svg]:size-9"
      />
    </PageTransition>
  );
}
