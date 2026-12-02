"use client";

import { CameraOff } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";

/**
 * Covers a running game while the camera is unplugged. Same look as the hand
 * status hint, scaled up to be read from the sofa. The backdrop also stops
 * stray input from reaching a game that cannot see the player.
 */
export function CameraLostOverlay() {
  const text = useI18n().t.tv.hand.lost;

  return (
    <div
      role="status"
      className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 px-8"
    >
      <div
        className="flex max-w-full items-center gap-6 rounded-full border border-white/15 bg-black/60 px-12 py-7 text-4xl font-semibold text-white/90 backdrop-blur-xl"
        style={{ animation: "kf-hint-in 0.5s ease both" }}
      >
        <CameraOff className="h-12 w-12 shrink-0 text-destructive" />
        <span className="text-balance">{text}</span>
      </div>
    </div>
  );
}
