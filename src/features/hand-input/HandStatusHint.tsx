"use client";

import { CameraOff, Hand, LoaderCircle } from "lucide-react";
import type { TrackerStatus } from "./tracker";
import { useI18n } from "@/features/i18n/I18nProvider";

/**
 * One line at the bottom of the screen telling the player what hand control is
 * doing. Nothing shows while a hand is being tracked, and on screens with
 * nothing to select (the pairing QR code) only a camera problem is shown, so
 * the hint never sits over information the player needs. A camera that was
 * unplugged counts as a problem on every screen, because without it nothing
 * on the screen can be reached.
 *
 * The delays are CSS animation delays rather than timers: the hint mounts the
 * moment the hand disappears and only becomes visible if it stays gone, so a
 * one-frame tracking dropout never flashes it.
 */
export function HandStatusHint({
  status,
  handVisible,
  hasTargets,
}: {
  status: TrackerStatus;
  handVisible: boolean;
  hasTargets: boolean;
}) {
  const h = useI18n().t.tv.hand;
  const MESSAGES: Partial<Record<TrackerStatus, string>> = {
    denied: h.denied,
    "no-camera": h.noCamera,
    lost: h.lost,
    error: h.error,
  };
  let icon: React.ReactNode;
  let text: string;
  let delay: string;

  if ((status === "loading" || status === "ready") && !hasTargets) {
    return null;
  } else if (status === "loading") {
    icon = <LoaderCircle className="h-7 w-7 animate-spin" />;
    text = h.starting;
    delay = "1s";
  } else if (status === "ready") {
    if (handVisible) return null;
    icon = <Hand className="h-7 w-7 text-primary" />;
    text = h.raise;
    delay = "2s";
  } else {
    icon = <CameraOff className="h-7 w-7 text-destructive" />;
    text = MESSAGES[status] ?? MESSAGES.error!;
    delay = "0s";
  }

  return (
    <div
      key={`${status}-${handVisible}`}
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-8 z-[999] flex justify-center px-6"
    >
      <div
        className="flex items-center gap-4 rounded-full border-2 border-border bg-card px-8 py-4 text-2xl font-bold text-foreground shadow-[0_16px_36px_-14px_rgba(26,46,116,0.5)]"
        style={{ animation: `kf-hint-in 0.5s ease ${delay} both` }}
      >
        {icon}
        <span>{text}</span>
      </div>
    </div>
  );
}
