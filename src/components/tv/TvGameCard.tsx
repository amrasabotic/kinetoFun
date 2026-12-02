"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Lock } from "lucide-react";
import type { Game } from "@/types";
import { useI18n } from "@/features/i18n/I18nProvider";

/** Large game tile for the TV games home, sized to be read from the sofa. */
export function TvGameCard({ game, favorite }: { game: Game; favorite: boolean }) {
  const image = game.coverImage || game.thumbnail;
  const { fmt } = useI18n();

  return (
    <Link
      href={`/tvsetup/games/${game.id}`}
      data-focusable
      className="relative flex h-full overflow-hidden rounded-3xl bg-card shadow-[0_16px_32px_-18px_rgba(0,0,0,0.9)]"
    >
      {image ? (
        // A TV page shows every tile at once, so no cover waits for a scroll that never comes.
        <Image src={image} alt="" fill sizes="25vw" className="object-cover" loading="eager" />
      ) : (
        <div className={`absolute inset-0 bg-gradient-to-br ${game.cover}`} />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

      <div className="absolute right-4 top-4 flex gap-2">
        {favorite && (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55">
            <Heart className="h-6 w-6 fill-destructive text-destructive" />
          </span>
        )}
        {game.unlockCost ? (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ticket">
            <Lock className="h-6 w-6 text-ticket-foreground" />
          </span>
        ) : null}
      </div>

      <div className="relative mt-auto p-6">
        <p className="font-display text-4xl leading-[1.1] text-white drop-shadow">{game.title}</p>
        <p className="mt-1 text-2xl font-semibold text-white/80">{fmt.category(game.category)}</p>
      </div>
    </Link>
  );
}
