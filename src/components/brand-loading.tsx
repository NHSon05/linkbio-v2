import { BrandMark } from "@/components/brand-mark";
import { cn } from "@/lib/utils";

export function BrandLoading({
  label = "Đang tải…",
  className,
  iconClassName,
}: {
  label?: string;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <div
      role="status"
      data-slot="brand-loader"
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground",
        className,
      )}
    >
      <BrandMark
        className={cn("size-6 rounded-md [&_svg]:size-4", iconClassName)}
      />
      <span>{label}</span>
    </div>
  );
}
