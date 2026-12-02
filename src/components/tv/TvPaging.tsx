"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/features/i18n/I18nProvider";

/** Tiles per page on every TV grid: two rows of four. */
export const TV_PAGE_SIZE = 8;

/** A tall page arrow beside a grid. Holding on it keeps turning pages. */
export function TvPageTile({
  direction,
  disabled,
  narrow = false,
  onClick,
}: {
  direction: "previous" | "next";
  disabled: boolean;
  /** Beside a preview panel, where the grid has less room. */
  narrow?: boolean;
  onClick: () => void;
}) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  const r = useI18n().t.profile.rewards;
  return (
    <button
      type="button"
      data-focusable
      data-dwell-repeat
      disabled={disabled}
      onClick={onClick}
      aria-label={direction === "previous" ? r.previousPage : r.nextPage}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-3xl bg-card/80 text-foreground shadow-[0_12px_26px_-18px_rgba(26,46,116,0.5)] transition hover:bg-card disabled:opacity-30 disabled:shadow-none",
        narrow ? "w-24" : "w-28",
      )}
    >
      <Icon className={narrow ? "h-14 w-14" : "h-16 w-16"} />
    </button>
  );
}

/**
 * Two rows of four tiles. A page with four tiles or fewer keeps the tile
 * height of a full page and sits as one row in the middle, so a short list
 * does not leave the lower half of the screen empty.
 */
export function TvTileGrid({ count, children }: { count: number; children: React.ReactNode }) {
  return (
    <ul
      className={cn(
        "grid min-h-0 flex-1 grid-cols-4 gap-6",
        count <= 4 ? "grid-rows-[calc((100%_-_var(--spacing)*6)/2)] content-center" : "grid-rows-2",
      )}
    >
      {children}
    </ul>
  );
}
