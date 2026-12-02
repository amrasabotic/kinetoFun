"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * A game cover that fills its positioned parent. A shimmer holds the space until
 * the image arrives, and the game's gradient replaces an image that is missing or
 * fails to load, so a card never shows an empty box or a broken-image icon.
 */
export function CoverImage({
  src,
  alt,
  gradient,
  sizes,
  preload,
  eager,
  className,
}: {
  src?: string | null;
  alt: string;
  gradient: string;
  sizes: string;
  preload?: boolean;
  /** Load at once rather than when scrolled near, for screens that show every cover without scrolling. */
  eager?: boolean;
  className?: string;
}) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return <div className={cn("absolute inset-0 bg-gradient-to-br", gradient)} />;
  }
  const loaded = loadedSrc === src;
  return (
    <>
      {!loaded && <div aria-hidden className="kf-skeleton absolute inset-0" />}
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        preload={preload}
        loading={eager ? "eager" : undefined}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
        className={cn(
          "object-cover transition-opacity duration-500 ease-out",
          loaded ? "opacity-100" : "opacity-0",
          className,
        )}
      />
    </>
  );
}
