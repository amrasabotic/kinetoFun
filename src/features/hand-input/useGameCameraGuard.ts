"use client";

import { useEffect, useState, type RefObject } from "react";
import { createCameraPresence } from "./camera-presence";
import { watchVideoInputs } from "./video-inputs";

/**
 * Watches the video inputs while a game runs in a frame. The game opens its
 * own camera and cannot reopen it after an unplug, so when a camera returns
 * the frame is reloaded once.
 */
export function useGameCameraGuard(
  enabled: boolean,
  frameRef: RefObject<HTMLIFrameElement | null>,
): { cameraMissing: boolean } {
  const [cameraMissing, setCameraMissing] = useState(false);

  useEffect(() => {
    if (!enabled || !navigator.mediaDevices) return;
    const update = createCameraPresence();

    return watchVideoInputs(
      navigator.mediaDevices,
      (hasVideoInput) => {
        const decision = update(hasVideoInput);
        setCameraMissing(decision.cameraMissing);
        if (decision.reloadFrame) frameRef.current?.contentWindow?.location.reload();
      },
      { initial: true },
    );
  }, [enabled, frameRef]);

  return { cameraMissing: enabled && cameraMissing };
}
