"use client";

import { Suspense, useMemo, useState, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useGames } from "@/features/games/useGames";
import { searchGames } from "@/services/games.service";
import { GameCard, GameCardSkeleton } from "@/components/game/GameCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { Pagination } from "@/components/ui/Pagination";
import { cn } from "@/lib/utils";
import { clampPage } from "@/lib/pagination";
import { useI18n } from "@/features/i18n/I18nProvider";
import type { Category, Game } from "@/types";

// Fills whole rows at the 4- and 5-column widths and ten rows of two on a phone.
const PAGE_SIZE = 20;

// Roughly the widths of "All" and the category names, so the row does not jump when they arrive.
const CHIP_WIDTHS = ["w-16", "w-24", "w-24", "w-24", "w-28", "w-24", "w-32"];

const CHIP =
  "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition focus:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const CHIP_ON = "bg-primary text-primary-foreground shadow-lg shadow-primary/30";
const CHIP_OFF =
  "border border-border/50 bg-card/20 text-muted-foreground backdrop-blur-sm hover:border-primary/50 hover:bg-card/40 hover:text-foreground";

function inCategory(game: Game, slug: string, category?: Category) {
  return game.categoryId === category?.id || game.category.toLowerCase() === slug;
}

function LibraryContent() {
  const { games, loading } = useGames();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [categories, setCategories] = useState<Category[] | null>(null);
  const gridTop = useRef<HTMLDivElement>(null);
  const featuredOnly = searchParams.get("featured") === "1";
  const categorySlug = searchParams.get("category")?.toLowerCase() ?? null;
  const selectedCategory = categories?.find((c) => c.slug === categorySlug);
  const { t, fmt } = useI18n();
  const l = t.games.library;

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((data: { categories: Category[] }) => setCategories(data.categories ?? []))
      .catch(() => setCategories([]));
  }, []);

  // Search and the featured filter narrow every category, so the chip counts follow them.
  const searched = useMemo(() => {
    const found = searchGames(games, query);
    return featuredOnly ? found.filter((g) => g.featured) : found;
  }, [games, query, featuredOnly]);

  const results = useMemo(
    () => (categorySlug ? searched.filter((g) => inCategory(g, categorySlug, selectedCategory)) : searched),
    [searched, categorySlug, selectedCategory],
  );

  const totalPages = Math.ceil(results.length / PAGE_SIZE);
  const page = clampPage(searchParams.get("page"), totalPages);
  const pageGames = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Category and page live in the URL, so a shared link or Back returns to the same view.
  function setParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function goToPage(next: number) {
    setParams({ page: next > 1 ? String(next) : null });
    const reduce =
      document.documentElement.hasAttribute("data-reduce-motion") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gridTop.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  function search(value: string) {
    setQuery(value);
    if (searchParams.has("page")) setParams({ page: null });
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-black tracking-tight text-foreground sm:text-4xl">
          {l.title}
        </h1>
        {loading ? (
          <Skeleton className="h-6 w-44 rounded-full" />
        ) : (
          <p className="text-muted-foreground">{l.count(results.length, featuredOnly)}</p>
        )}
      </header>

      <div ref={gridTop} className="flex scroll-mt-28 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full max-w-sm">
          <TextField
            label={l.search}
            placeholder={l.searchPlaceholder}
            value={query}
            onChange={(e) => search(e.target.value)}
            className="!border-border/50 !bg-card/40"
          />
        </div>

        {loading || categories === null ? (
          <div className="flex flex-wrap gap-2" aria-busy="true">
            {CHIP_WIDTHS.map((w, i) => (
              <Skeleton key={i} className={cn("h-9 rounded-full", w)} />
            ))}
          </div>
        ) : (
          <div className="kf-rise flex flex-wrap gap-2">
            <button
              data-focusable
              onClick={() => setParams({ category: null, page: null })}
              aria-pressed={!categorySlug}
              className={cn(CHIP, !categorySlug ? CHIP_ON : CHIP_OFF)}
            >
              {l.all}
              <ChipCount active={!categorySlug} count={searched.length} />
            </button>
            {categories.map((category) => {
              const active = categorySlug === category.slug;
              const count = searched.filter((g) => inCategory(g, category.slug, category)).length;
              return (
                <button
                  key={category.id}
                  data-focusable
                  onClick={() => setParams({ category: category.slug, page: null })}
                  aria-pressed={active}
                  className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                >
                  {fmt.category(category.name)}
                  <ChipCount active={active} count={count} />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <GameCardSkeleton key={i} />
          ))}
        </div>
      ) : results.length === 0 ? (
        <p className="rounded-2xl border border-border/40 bg-card/10 p-12 text-center text-muted-foreground backdrop-blur-sm">
          {query ? l.noMatch(query) : l.noneHere}
        </p>
      ) : (
        <>
          <div
            key={`${categorySlug}-${page}`}
            className="kf-rise grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
          >
            {pageGames.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
              <p className="text-sm font-semibold tabular-nums text-muted-foreground">
                {t.common.pagination.showing(
                  (page - 1) * PAGE_SIZE + 1,
                  Math.min(page * PAGE_SIZE, results.length),
                  results.length,
                )}
              </p>
              <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ChipCount({ active, count }: { active: boolean; count: number }) {
  return (
    <span
      className={cn(
        "min-w-6 rounded-full px-1.5 text-center text-xs font-bold tabular-nums",
        active ? "bg-white/25 text-white" : "bg-foreground/8 text-muted-foreground",
      )}
    >
      {count}
    </span>
  );
}

export default function LibraryPage() {
  return (
    <Suspense>
      <LibraryContent />
    </Suspense>
  );
}
