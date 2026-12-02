"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { pageItems } from "@/lib/pagination";
import { useI18n } from "@/features/i18n/I18nProvider";

const STEP =
  "flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-foreground transition " +
  "hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  "disabled:pointer-events-none disabled:opacity-35";

export function Pagination({
  page,
  totalPages,
  onChange,
  className,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  const p = useI18n().t.common.pagination;
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={p.label}
      className={cn(
        "flex items-center gap-1 rounded-full border border-foreground/10 bg-card p-1.5",
        "shadow-[0_10px_28px_-14px_rgba(26,46,116,0.45)]",
        className,
      )}
    >
      <button
        type="button"
        data-focusable
        className={STEP}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label={p.previous}
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={2.75} />
        <span className="hidden sm:inline">{p.previous}</span>
      </button>

      <ol className="hidden items-center gap-1 sm:flex">
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden className="w-8 text-center text-sm font-bold text-muted-foreground">
              ...
            </li>
          ) : (
            <li key={item}>
              <button
                type="button"
                data-focusable
                onClick={() => onChange(item)}
                aria-label={p.page(item)}
                aria-current={item === page ? "page" : undefined}
                className={cn(
                  "flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-bold tabular-nums transition",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  item === page
                    ? "bg-foreground text-white shadow-[0_6px_14px_-6px_rgba(26,46,116,0.7)]"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                {item}
              </button>
            </li>
          ),
        )}
      </ol>

      <span className="px-2 text-sm font-bold tabular-nums text-foreground sm:hidden" aria-live="polite">
        {p.pageOf(page, totalPages)}
      </span>

      <button
        type="button"
        data-focusable
        className={STEP}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label={p.next}
      >
        <span className="hidden sm:inline">{p.next}</span>
        <ChevronRight className="h-4 w-4" strokeWidth={2.75} />
      </button>
    </nav>
  );
}
