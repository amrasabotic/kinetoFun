"use client";

import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/features/i18n/I18nProvider";
import { Skeleton } from "@/components/ui/Skeleton";
import { TvButton } from "./TvButton";
import { TvTileGrid, TV_PAGE_SIZE } from "./TvPaging";

// Placeholders for the TV screens while their data loads. Each one keeps the
// outline of the screen it stands in for, so nothing jumps when the content
// arrives. Back stays a real button: a player on a slow connection can leave.

const SCREEN = "flex h-[calc(100vh_-_var(--spacing)*24)] flex-col";

function TabsSkeleton({ widths }: { widths: string[] }) {
  return (
    <div className="flex gap-4">
      {widths.map((w, i) => (
        <Skeleton key={i} className={cn("h-16 rounded-full", w)} />
      ))}
    </div>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  return (
    <TvButton variant="secondary" onClick={onBack}>
      <ArrowLeft className="h-7 w-7" />
      {t.common.actions.back}
    </TvButton>
  );
}

/** The games home: greeting, tickets, tabs and a full page of game tiles. */
export function TvGamesHomeSkeleton() {
  const label = useI18n().t.tv.home.loading;
  return (
    <div role="status" aria-label={label} className={cn(SCREEN, "gap-7")}>
      <header className="flex items-center justify-between">
        <Skeleton className="h-[3.75rem] w-[22rem] rounded-2xl" />
        <div className="flex items-center gap-6">
          <Skeleton className="h-16 w-44 rounded-full" />
          <Skeleton className="h-16 w-56 rounded-full" />
        </div>
      </header>

      <TabsSkeleton widths={["w-72", "w-48", "w-44", "w-36", "w-36", "w-36"]} />

      <div className="flex min-h-0 flex-1 gap-6">
        <Skeleton className="w-28 shrink-0 rounded-3xl" />
        <TvTileGrid count={TV_PAGE_SIZE}>
          {Array.from({ length: TV_PAGE_SIZE }).map((_, i) => (
            <li key={i} className="min-h-0">
              <Skeleton className="relative h-full rounded-3xl">
                <div className="absolute inset-x-6 bottom-6 space-y-3">
                  <div className="h-9 w-3/4 rounded-full bg-white/70" />
                  <div className="h-6 w-1/3 rounded-full bg-white/70" />
                </div>
              </Skeleton>
            </li>
          ))}
        </TvTileGrid>
        <Skeleton className="w-28 shrink-0 rounded-3xl" />
      </div>

      <Skeleton className="mx-auto h-8 w-80 rounded-full" />
    </div>
  );
}

/** One game: cover on the left, title, details and the play button on the right. */
export function TvGameSkeleton({ onBack }: { onBack: () => void }) {
  const label = useI18n().t.common.actions.loading;
  return (
    <div className={cn(SCREEN, "gap-8")}>
      <div className="flex items-center justify-between">
        <BackButton onBack={onBack} />
        <Skeleton className="h-16 w-56 rounded-full" />
      </div>

      <div role="status" aria-label={label} className="flex min-h-0 flex-1 items-center gap-14">
        <Skeleton className="aspect-video w-[48%] shrink-0 rounded-3xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Skeleton className="h-[4.5rem] w-4/5 rounded-2xl" />
          <Skeleton className="h-9 w-full rounded-full" />
          <Skeleton className="h-8 w-2/3 rounded-full" />
          <div className="mt-4 flex gap-6">
            <Skeleton className="h-24 w-72 rounded-full" />
            <Skeleton className="h-24 w-80 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The shop: its title, the balance, the section tabs and the shelf below them. */
export function TvShopSkeleton({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  return (
    <div className={cn(SCREEN, "gap-7")}>
      <header className="flex items-center gap-8">
        <BackButton onBack={onBack} />
        <h1 className="flex-1 font-display text-6xl leading-none">{t.common.nav.shop}</h1>
        <Skeleton className="h-16 w-40 rounded-full" />
      </header>

      <div role="status" aria-label={t.tv.shop.opening} className="flex min-h-0 flex-1 flex-col gap-7">
        <TabsSkeleton widths={["w-64", "w-56", "w-48", "w-44", "w-48"]} />
        <Skeleton className="min-h-0 flex-1 rounded-3xl" />
      </div>
    </div>
  );
}
