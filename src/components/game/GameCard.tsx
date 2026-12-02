'use client';

import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSession } from "@/features/auth/session-context";
import { useI18n } from "@/features/i18n/I18nProvider";
import { FavoriteButton } from "./FavoriteButton";
import { CoverImage } from "./CoverImage";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Game } from "@/types";
import { Play, Users, Star } from "lucide-react";

export function GameCard({
  game,
  className,
}: {
  game: Game;
  className?: string;
}) {
  const { isAuthenticated } = useSession();
  const { t, fmt } = useI18n();

  return (
    <Link
      href={`/games/${game.id}`}
      data-focusable
      className={cn(
        "group relative flex w-full flex-col overflow-hidden rounded-2xl",
        "border border-border/40 bg-card/40",
        "transition-all duration-300 ease-out",
        "hover:-translate-y-2 hover:shadow-[0_20px_60px_rgba(26,172,224,0.25)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
        className,
      )}
    >
      {/* ── Cover ───────────────────────────────────────────────── */}
      <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br">
        <CoverImage
          src={game.coverImage || game.thumbnail}
          alt={game.title}
          gradient={game.cover}
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        />

        {/* Depth scrim — lightens on hover to feel interactive */}
        <div className="absolute inset-0 bg-black/20 transition-colors duration-300 group-hover:bg-black/10" />

        {/* Top row: category + rating */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-start justify-between p-2.5 gap-2">
          <span
            className="truncate rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md"
            style={{
              background: `${game.accent ?? "#1AACE0"}bb`,
              border: `1px solid ${game.accent ?? "#1AACE0"}55`,
            }}
          >
            {fmt.category(game.category)}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="flex items-center gap-0.5 rounded-full border border-amber-400/30 bg-black/35 px-2 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-md">
              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              {game.rating.toFixed(1)}
            </span>
            {isAuthenticated && <FavoriteButton gameId={game.id} />}
          </div>
        </div>

        {/* Centre: play button — slides up on hover */}
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div
            className={cn(
              "flex h-12 w-12 translate-y-3 scale-90 items-center justify-center rounded-full opacity-0",
              "border border-white/50 bg-white/20 backdrop-blur-md",
              "transition-all duration-300 group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100",
            )}
            style={{ boxShadow: "0 0 28px rgba(26,172,224,0.55)" }}
          >
            <Play className="ml-0.5 h-5 w-5 fill-white text-white" />
          </div>
        </div>

        {/* Bottom gradient for text legibility */}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {/* Title on cover */}
        <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-3">
          {game.unlockCost && (
            <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-bold text-amber-950">
              {t.games.secretWorld}
            </span>
          )}
          <h3 className="line-clamp-2 text-xs font-bold leading-snug text-white drop-shadow-md sm:text-sm">
            {game.title}
          </h3>
        </div>
      </div>

      {/* ── Footer strip ────────────────────────────────────────── */}
      <div className="flex items-center justify-between border-t border-border/40 bg-card/80 px-3 py-2 backdrop-blur-sm">
        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <Users className="h-3 w-3 shrink-0" />
          <span className="truncate">{fmt.players(game.players)}</span>
        </div>
        <span className="shrink-0 rounded-full bg-muted/70 px-2 py-0.5 text-[10px] font-bold text-muted-foreground transition-colors duration-200 group-hover:bg-primary/15 group-hover:text-primary">
          {t.games.playArrow}
        </span>
      </div>
    </Link>
  );
}

/** Stands in for a GameCard while the game list loads, with the same outline. */
export function GameCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("flex w-full flex-col overflow-hidden rounded-2xl border border-border/40 bg-card/40", className)}
    >
      <div className="relative aspect-[3/4]">
        <Skeleton className="absolute inset-0" />
        <Skeleton className="absolute left-2.5 top-2.5 h-4 w-16 rounded-full !bg-white/50" />
        <div className="absolute inset-x-3 bottom-3 space-y-1.5">
          <Skeleton className="h-3 w-4/5 rounded-full !bg-white/50" />
          <Skeleton className="h-3 w-1/2 rounded-full !bg-white/50" />
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-border/40 bg-card/80 px-3 py-2">
        <Skeleton className="h-3 w-14 rounded-full" />
        <Skeleton className="h-4 w-12 rounded-full" />
      </div>
    </div>
  );
}
