"use client";

import { useState } from "react";
import Image from "next/image";

/**
 * A game cover that falls back to the game's colour gradient when there is no
 * image or the image cannot be loaded, so a missing file never shows the
 * browser's broken-image icon on the TV.
 */
export function TvCover({ src, gradient, sizes }: { src?: string | null; gradient: string; sizes: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return <div className={`absolute inset-0 bg-gradient-to-br ${gradient}`} />;
  }
  // A TV page shows every tile at once, so no cover waits for a scroll that never comes.
  return (
    <Image src={src} alt="" fill sizes={sizes} className="object-cover" loading="eager" onError={() => setFailedSrc(src)} />
  );
}
