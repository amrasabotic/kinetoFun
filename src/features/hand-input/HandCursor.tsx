"use client";

import { useImperativeHandle, useRef, type Ref } from "react";

const SIZE = 84;
const RADIUS = 36;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export interface HandCursorHandle {
  /** `point` in viewport pixels, or null to hide the cursor. */
  update(point: { x: number; y: number } | null, progress: number, engaged: boolean): void;
}

/**
 * The on-screen hand pointer: a ring that fills while the hand holds over a
 * target. Driven imperatively at camera rate so following the hand never
 * re-renders the page underneath.
 */
export function HandCursor({ ref }: { ref: Ref<HandCursorHandle> }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<SVGCircleElement>(null);
  const edgeRef = useRef<SVGCircleElement>(null);

  useImperativeHandle(
    ref,
    () => ({
      update(point, progress, engaged) {
        const root = rootRef.current;
        if (!root) return;
        if (!point) {
          root.style.opacity = "0";
          return;
        }
        root.style.opacity = "1";
        root.style.transform = `translate3d(${point.x - SIZE / 2}px, ${point.y - SIZE / 2}px, 0)`;
        root.dataset.engaged = engaged ? "true" : "false";
        const offset = String(CIRCUMFERENCE * (1 - progress));
        if (progressRef.current) progressRef.current.style.strokeDashoffset = offset;
        if (edgeRef.current) edgeRef.current.style.strokeDashoffset = offset;
      },
    }),
    [],
  );

  return (
    <div
      ref={rootRef}
      aria-hidden
      data-engaged="false"
      className="group pointer-events-none fixed left-0 top-0 z-[1000] opacity-0 transition-opacity duration-150 will-change-transform"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-full w-full drop-shadow-[0_4px_10px_rgba(10,20,56,0.45)] transition-transform duration-150 group-data-[engaged=true]:scale-110"
      >
        {/* A white ring on a navy ring, so the cursor reads on the light
            screens, on cover art and on blue buttons alike. */}
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="rgba(255,255,255,0.25)" stroke="#1a2e74" strokeWidth={8} />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="white" strokeWidth={3} />
        {/* A wider navy arc under the progress arc: the progress blue is close
            to the blue of the primary buttons, and without a dark edge the
            fill disappears on exactly the buttons a player is holding over. */}
        <circle
          ref={edgeRef}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="#1a2e74"
          strokeWidth={12}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
        <circle
          ref={progressRef}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="#1aace0"
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={7} fill="white" stroke="#1a2e74" strokeWidth={2.5} />
      </svg>
    </div>
  );
}
