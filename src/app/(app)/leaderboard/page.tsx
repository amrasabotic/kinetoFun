"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
import { useGames } from "@/features/games/useGames";
import { useLeaderboard } from "@/features/scores/useLeaderboard";
import { useSession } from "@/features/auth/session-context";
import {
  LeaderboardTable,
  LeaderboardTableSkeleton,
} from "@/components/leaderboard/LeaderboardTable";
import { CoverImage } from "@/components/game/CoverImage";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { searchGames } from "@/services/games.service";
import { useI18n } from "@/features/i18n/I18nProvider";

const GLOBAL = "global";

/** Title widths vary so the placeholder list reads as game names. */
const SIDEBAR_SKELETON_WIDTHS = ["w-28", "w-32", "w-24", "w-36", "w-28", "w-20", "w-32", "w-24", "w-28", "w-36"];
const CHIP_SKELETON_WIDTHS = ["w-24", "w-32", "w-28", "w-36"];

export default function LeaderboardPage() {
  const { user } = useSession();
  const { games: allGames, loading: gamesLoading } = useGames();
  const [selected, setSelected] = useState<string>(GLOBAL);
  const [query, setQuery] = useState("");
  const lb = useI18n().t.leaderboard;

  const visibleGames = searchGames(allGames, query);

  const { entries, loading, error } = useLeaderboard(
    selected === GLOBAL ? null : selected,
  );

  const selectedGame = allGames.find((g) => g.id === selected);
  const selectedTitle =
    selected === GLOBAL
      ? lb.globalTitle
      : lb.gameTitle(selectedGame?.title ?? selected);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-black tracking-tight text-foreground sm:text-4xl">
          {lb.title}
        </h1>
        <p className="text-muted-foreground">{lb.subtitle}</p>
      </header>

      {/* Mobile: search + horizontal scrollable strip */}
      <div className="md:hidden space-y-2">
        <SearchInput query={query} onChange={setQuery} />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <MobileChip
            active={selected === GLOBAL}
            onClick={() => setSelected(GLOBAL)}
          >
            <Globe className="h-4 w-4" strokeWidth={2.5} aria-hidden />
            {lb.global}
          </MobileChip>
          {gamesLoading
            ? CHIP_SKELETON_WIDTHS.map((w, i) => (
                <Skeleton key={i} className={cn("h-9 shrink-0 rounded-full", w)} />
              ))
            : visibleGames.map((game) => (
                <MobileChip
                  key={game.id}
                  active={selected === game.id}
                  onClick={() => setSelected(game.id)}
                >
                  {game.title}
                </MobileChip>
              ))}
        </div>
      </div>

      {/* The board grows with the page; on desktop only the game list is sticky and scrolls on its own. */}
      <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:items-start md:gap-6">
        <aside className="sticky top-28 hidden max-h-[calc(100dvh-9rem)] flex-col overflow-hidden md:flex rounded-2xl border border-border/30 bg-card/40 shadow-[0_12px_32px_-20px_rgba(26,46,116,0.45)]">
          <div className="px-3 py-3 border-b border-border/20 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/60">
              {lb.games}
            </p>
            <SearchInput query={query} onChange={setQuery} />
          </div>
          <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-2">
            {!query && (
              <SidebarItem
                active={selected === GLOBAL}
                onClick={() => setSelected(GLOBAL)}
                thumbnail={null}
                cover={null}
                title={lb.global}
                isGlobal
              />
            )}
            {gamesLoading
              ? SIDEBAR_SKELETON_WIDTHS.map((w, i) => (
                  <div key={i} aria-hidden className="flex items-center gap-3 px-2.5 py-2">
                    <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                    <Skeleton className={cn("h-3.5 rounded-full", w)} />
                  </div>
                ))
              : visibleGames.map((game) => (
                  <SidebarItem
                    key={game.id}
                    active={selected === game.id}
                    onClick={() => setSelected(game.id)}
                    thumbnail={game.thumbnail ?? game.coverImage ?? null}
                    cover={game.cover}
                    title={game.title}
                  />
                ))}
            {!gamesLoading && visibleGames.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-muted-foreground/50">
                {lb.noGames}
              </p>
            )}
          </nav>
        </aside>

        <section className="flex min-w-0 flex-col gap-4">
          <h2 className="text-xl font-bold text-foreground">{selectedTitle}</h2>
          <LeaderboardContent
            loading={loading}
            error={error}
            entries={entries}
            userId={user?.id}
          />
        </section>
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function LeaderboardContent({
  loading,
  error,
  entries,
  userId,
}: {
  loading: boolean;
  error: string | null;
  entries: ReturnType<typeof useLeaderboard>["entries"];
  userId?: string;
}) {
  const { t, serverText } = useI18n();
  if (loading) return <LeaderboardTableSkeleton />;
  if (error) {
    return (
      <p className="rounded-2xl border border-border/40 bg-card/40 p-6 text-center text-sm text-muted-foreground">
        {serverText(error)}
      </p>
    );
  }
  if (entries.length === 0) {
    return (
      <p className="rounded-2xl border border-border/40 bg-card/40 p-6 text-center text-sm text-muted-foreground">
        {t.leaderboard.empty}
      </p>
    );
  }
  return <LeaderboardTable entries={entries} highlightUserId={userId} />;
}

function SidebarItem({
  active,
  onClick,
  thumbnail,
  cover,
  title,
  isGlobal = false,
}: {
  active: boolean;
  onClick: () => void;
  thumbnail: string | null;
  cover: string | null;
  title: string;
  isGlobal?: boolean;
}) {
  return (
    <button
      data-focusable
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "bg-primary/15 font-semibold text-foreground"
          : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
      )}
    >
      {/* Thumbnail / fallback */}
      <span className="relative flex-shrink-0 w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center text-base">
        {isGlobal ? (
          <span className="flex h-full w-full items-center justify-center rounded-lg bg-gradient-to-br from-primary to-[#1A2E74] text-white">
            <Globe className="h-4 w-4" strokeWidth={2.5} />
          </span>
        ) : thumbnail ? (
          <CoverImage
            src={thumbnail}
            alt=""
            gradient={cover ?? "from-primary to-[#1A2E74]"}
            sizes="32px"
          />
        ) : (
          <span
            className={cn(
              "w-full h-full flex items-center justify-center rounded-lg text-xs font-bold text-white/80",
              cover ?? "bg-gradient-to-br from-primary to-[#1A2E74]",
            )}
          >
            {title.charAt(0)}
          </span>
        )}
      </span>

      <span className="truncate text-sm">{title}</span>
    </button>
  );
}

function SearchInput({
  query,
  onChange,
}: {
  query: string;
  onChange: (v: string) => void;
}) {
  const placeholder = useI18n().t.games.library.searchPlaceholder;
  return (
    <div className="relative">
      <svg
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/50"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={2}
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m21 21-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0Z"
        />
      </svg>
      <input
        type="text"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "w-full rounded-lg bg-background/40 border border-border/30 py-1.5 pl-8 pr-3",
          "text-xs text-foreground placeholder:text-muted-foreground/40",
          "focus:outline-none focus:border-primary/50 focus:bg-background/60 transition",
        )}
      />
    </div>
  );
}

function MobileChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      data-focusable
      onClick={onClick}
      className={cn(
        "flex flex-shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition focus:outline-none",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-card/20 text-muted-foreground border border-border/40 hover:bg-muted/30 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
