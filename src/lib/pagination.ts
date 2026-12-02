export type PageItem = number | "gap";

/**
 * The page buttons to show for `current` of `total` pages: always the first and
 * last page, the current page with one neighbour on each side, and a gap where
 * pages are skipped. A gap never hides a single page; that page is shown instead,
 * so the row keeps a stable length while paging through the middle.
 */
export function pageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const start = Math.max(2, Math.min(current - 1, total - 4));
  const end = Math.min(total - 1, Math.max(current + 1, 5));
  const items: PageItem[] = [1];
  if (start > 2) items.push(start === 3 ? 2 : "gap");
  for (let page = start; page <= end; page++) items.push(page);
  if (end < total - 1) items.push(end === total - 2 ? total - 1 : "gap");
  items.push(total);
  return items;
}

/** Reads a 1-based page number from a query value, clamped to the pages that exist. */
export function clampPage(raw: string | null, total: number): number {
  const page = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(page, Math.max(total, 1));
}
