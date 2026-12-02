import { cn } from "@/lib/utils";

/** A placeholder block with a shimmer, shaped by the caller to match the content it stands in for. */
export function Skeleton({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div aria-hidden className={cn("kf-skeleton", className)}>
      {children}
    </div>
  );
}
