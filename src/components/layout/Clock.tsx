"use client";

import { useSyncExternalStore } from "react";

function subscribe(onTick: () => void): () => void {
  const id = setInterval(onTick, 1000 * 30);
  return () => clearInterval(id);
}

// A minute-resolution string, so repeated reads stay equal until the time shows a change.
function readTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Render nothing on the server / first paint to avoid hydration mismatch.
const readServerTime = () => null;

/** Live clock for the top bar, console-dashboard style. */
export function Clock() {
  const time = useSyncExternalStore(subscribe, readTime, readServerTime);

  if (!time) return <span className="w-14" />;

  return (
    <time className="text-sm font-medium tabular-nums text-foreground/70">
      {time}
    </time>
  );
}
