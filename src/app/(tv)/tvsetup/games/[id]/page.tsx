"use client";

// /tvsetup/games/[id] — one game on the TV: details, best scores, and PLAY.
// A stop between the grid and the game, so a stray hold never launches one.

import { useState } from "react";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Heart, LoaderCircle, Play, Trophy } from "lucide-react";
import { UnlockWorldButton } from "@/components/game/UnlockWorldButton";
import { TvButton, TvButtonLink } from "@/components/tv/TvButton";
import { TvTicketLink } from "@/components/tv/TvTickets";
import { useSession } from "@/features/auth/session-context";
import { useGames } from "@/features/games/useGames";
import { useFavorites } from "@/features/games/useFavorites";
import { useLeaderboard } from "@/features/scores/useLeaderboard";
import { useShop } from "@/features/rewards/useShop";
import { useTvSignedIn } from "@/features/tv/useTvSignedIn";
import { tvHomeHref } from "@/features/tv/tv-home-state";
import { findGame } from "@/services/games.service";
import { tvGames } from "@/features/tv/tv-games";
import { useI18n } from "@/features/i18n/I18nProvider";

export default function TvGamePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const signedIn = useTvSignedIn();
  const { user } = useSession();
  const { games, loading } = useGames();
  const game = findGame(games, params.id);
  const { entries } = useLeaderboard(game?.id ?? null);
  const { isFavorite, toggleFavorite } = useFavorites();
  const { t, fmt } = useI18n();
  const d = t.tv.game;

  // Same rule as the desktop game page: admins can always play secret worlds.
  const isAdmin = user?.role === "admin" || user?.role === "superadmin";
  const needsUnlockCheck = Boolean(signedIn && game?.unlockCost && !isAdmin);
  const { shop, error: shopError, refresh: refreshShop } = useShop(needsUnlockCheck);
  const world = shop?.worlds.find((w) => w.gameId === game?.id);
  const locked = Boolean(world && !world.unlocked);
  const [unlocked, setUnlocked] = useState(false);

  const goBack = () => router.push(tvHomeHref());

  // If the shop is unreachable, PLAY still works: the play page enforces the lock.
  if (!signedIn || loading || (needsUnlockCheck && !shop && !shopError)) {
    return (
      <div className="flex h-[70vh] items-center justify-center" role="status">
        <LoaderCircle className="h-20 w-20 animate-spin text-primary" />
      </div>
    );
  }

  if (!game || !tvGames(games).some((g) => g.id === game.id)) {
    return (
      <div className="flex flex-col items-center gap-10 py-32 text-center">
        <h1 className="font-display text-6xl">{d.unavailable}</h1>
        <TvButton size="lg" onClick={goBack}>
          {t.games.backToGames}
        </TvButton>
      </div>
    );
  }

  const image = game.coverImage || game.thumbnail;
  const top = entries[0];
  const mine = user ? entries.find((e) => e.user.id === user.id) : undefined;
  const favorite = isFavorite(game.id);

  return (
    <div className="flex h-[calc(100vh_-_var(--spacing)*24)] flex-col gap-8">
      <div className="flex items-center justify-between">
        <TvButton variant="secondary" onClick={goBack}>
          <ArrowLeft className="h-7 w-7" />
          {t.common.actions.back}
        </TvButton>
        {/* Players come back here after every round, so this is where tickets just earned get spent. */}
        <TvTicketLink tickets={user?.tickets ?? 0} />
      </div>

      <div className="flex min-h-0 flex-1 items-center gap-14">
        <div className="relative aspect-video w-[48%] shrink-0 overflow-hidden rounded-3xl bg-card shadow-[0_24px_48px_-24px_rgba(0,0,0,0.95)]">
          {image ? (
            <Image src={image} alt="" fill sizes="48vw" className="object-cover" priority />
          ) : (
            <div className={`absolute inset-0 bg-gradient-to-br ${game.cover}`} />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <h1 className="font-display text-7xl leading-[1.05]">{game.title}</h1>
          <p className="text-3xl text-white/80">{game.tagline}</p>
          <p className="text-2xl text-white/70">
            <span className="text-accent">{fmt.category(game.category)}</span> · {fmt.players(game.players)} · {d.about(game.durationMinutes)}
          </p>

          {(top || mine) && (
            <div className="flex flex-wrap gap-8 text-2xl">
              {top && (
                <p className="flex items-center gap-3">
                  <Trophy className="h-7 w-7 text-accent" />
                  {d.topScore(fmt.number(top.score))}
                  <span className="text-white/70">· {top.user.displayName}</span>
                </p>
              )}
              {mine && <p>{d.yourBest(fmt.number(mine.score))}</p>}
            </div>
          )}

          {unlocked && !locked && (
            <p role="status" className="text-3xl font-bold text-success">
              {t.games.unlocked(game.title)}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-start gap-6">
            {locked && world ? (
              <UnlockWorldButton
                variant="tv"
                gameId={game.id}
                title={game.title}
                cost={world.unlockCost}
                onUnlocked={() => {
                  setUnlocked(true);
                  void refreshShop();
                }}
              />
            ) : (
              <TvButtonLink href={`/games/${game.id}/play`} size="xl">
                <Play className="h-10 w-10 fill-current" />
                {d.play}
              </TvButtonLink>
            )}
            <TvButton
              variant="secondary"
              size="tall"
              onClick={() => void toggleFavorite(game.id)}
              aria-pressed={favorite}
            >
              <Heart className={favorite ? "h-8 w-8 fill-destructive text-destructive" : "h-8 w-8"} />
              {favorite ? d.favorite : t.games.addFavorite}
            </TvButton>
          </div>
        </div>
      </div>
    </div>
  );
}
