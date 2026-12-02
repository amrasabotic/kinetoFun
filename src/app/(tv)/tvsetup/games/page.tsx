"use client";

// /tvsetup/games — the TV's home screen: pick a tab, page through games, open one.

import { Suspense, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import type { Game, GameCategory } from "@/types";
import { useSession } from "@/features/auth/session-context";
import { useGames } from "@/features/games/useGames";
import { useFavorites } from "@/features/games/useFavorites";
import { useContinuePlaying } from "@/features/sessions/useContinuePlaying";
import { useTvSignedIn } from "@/features/tv/useTvSignedIn";
import { saveTvHomeQuery } from "@/features/tv/tv-home-state";
import { tvGames } from "@/features/tv/tv-games";
import { TvGameCard } from "@/components/tv/TvGameCard";
import { TvPageTile, TvTileGrid, TV_PAGE_SIZE } from "@/components/tv/TvPaging";
import { TvTabs } from "@/components/tv/TvTabs";
import { TvTicketLink } from "@/components/tv/TvTickets";
import { useI18n } from "@/features/i18n/I18nProvider";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";

const CATEGORY_ORDER: GameCategory[] = ["Action", "Sports", "Arcade", "Puzzle", "Adventure", "Party"];

interface Tab {
  id: string;
  label: string;
  games: Game[];
}

function TvGamesHome() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const signedIn = useTvSignedIn();
  const { user } = useSession();
  const { games, loading: gamesLoading } = useGames();
  const { gameIds: recentIds, loading: recentLoading } = useContinuePlaying(signedIn);
  const { isFavorite, loaded: favoritesLoaded } = useFavorites();

  const playable = useMemo(() => tvGames(games), [games]);
  const { t, fmt } = useI18n();
  const h = t.tv.home;

  const tabs: Tab[] = [
    {
      id: "recent",
      label: t.home.dashboard.continuePlaying,
      games: recentIds.flatMap((id) => playable.find((g) => g.id === id) ?? []),
    },
    { id: "favorites", label: t.home.dashboard.favorites, games: playable.filter((g) => isFavorite(g.id)) },
    { id: "all", label: t.home.dashboard.allGames, games: playable },
    ...CATEGORY_ORDER.map((category) => ({
      id: category.toLowerCase(),
      label: fmt.category(category),
      games: playable.filter((g) => g.category === category),
    })),
  ].filter((tab) => tab.games.length > 0);

  if (!signedIn || gamesLoading || recentLoading || !favoritesLoaded) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-8" role="status">
        <LoaderCircle className="h-20 w-20 animate-spin text-primary" />
        <p className="text-3xl text-muted-foreground">{h.loading}</p>
      </div>
    );
  }

  if (tabs.length === 0) {
    return (
      <p className="py-40 text-center text-4xl font-bold text-muted-foreground">
        {h.empty}
      </p>
    );
  }

  const tab = tabs.find((x) => x.id === searchParams.get("tab")) ?? tabs[0];
  const pageCount = Math.ceil(tab.games.length / TV_PAGE_SIZE);
  const page = Math.min(Math.max(Number(searchParams.get("page")) || 1, 1), pageCount);
  const visible = tab.games.slice((page - 1) * TV_PAGE_SIZE, page * TV_PAGE_SIZE);

  const show = (tabId: string, pageNumber: number) => {
    const query = `?tab=${encodeURIComponent(tabId)}&page=${pageNumber}`;
    saveTvHomeQuery(query);
    router.replace(`/tvsetup/games${query}`, { scroll: false });
  };

  const firstName = user?.displayName?.split(" ")[0] || h.player;

  return (
    <div className="flex h-[calc(100vh_-_var(--spacing)*24)] flex-col gap-7">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-6xl leading-none">{h.hi(firstName)}</h1>
        <div className="flex items-center gap-6">
          <LanguagePicker variant="tv" tone="light" className="gap-3! [&_button]:min-w-0 [&_button]:h-16 [&_button]:px-6 [&_button]:py-0 [&_button]:text-2xl" />
          <TvTicketLink tickets={user?.tickets ?? 0} />
        </div>
      </header>

      <TvTabs tabs={tabs} activeId={tab.id} label={h.lists} onSelect={(id) => show(id, 1)} />

      <div className="flex min-h-0 flex-1 gap-6">
        <TvPageTile direction="previous" disabled={page <= 1} onClick={() => show(tab.id, page - 1)} />
        <TvTileGrid count={visible.length}>
          {visible.map((game) => (
            <li key={game.id} className="min-h-0">
              <TvGameCard game={game} favorite={isFavorite(game.id)} />
            </li>
          ))}
        </TvTileGrid>
        <TvPageTile direction="next" disabled={page >= pageCount} onClick={() => show(tab.id, page + 1)} />
      </div>

      <p className="text-center text-2xl text-muted-foreground">
        {h.page(tab.label, page, pageCount)}
      </p>
    </div>
  );
}

export default function TvGamesPage() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <TvGamesHome />
    </Suspense>
  );
}
