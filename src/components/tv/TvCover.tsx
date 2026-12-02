"use client";

import { CoverImage } from "@/components/game/CoverImage";

/**
 * A game cover on the TV: a placeholder until it loads, and the game's colour
 * gradient when there is no image or it cannot be loaded, so a missing file
 * never shows the browser's broken-image icon.
 */
export function TvCover({ src, gradient, sizes }: { src?: string | null; gradient: string; sizes: string }) {
  // A TV page shows every tile at once, so no cover waits for a scroll that never comes.
  return <CoverImage src={src} alt="" gradient={gradient} sizes={sizes} eager />;
}
