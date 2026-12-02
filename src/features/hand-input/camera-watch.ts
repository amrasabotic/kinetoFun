// Decision rules for a camera that is unplugged while hand control runs and
// plugged back in later. Pure: the tracker feeds it browser events and does
// what each decision says, so the rules are testable without a camera.
//
// Rules:
// - A lost camera shows the "lost" status at once.
// - While lost, a start is attempted when a video input appears, and on a
//   slow timer in case the browser never reports the device change.
// - Failed starts retry with a doubling delay up to a cap.
// - At most one start is in flight; a burst of events causes at most one start.
// - An event that changes nothing returns an idle decision.

export type WatchEvent =
  | { type: "track-ended" }
  | { type: "devices-changed"; hasVideoInput: boolean }
  | { type: "retry-timer" }
  | { type: "start-succeeded" }
  | { type: "start-failed" };

/** What the host does with its single retry timer. */
export type RetryTimer =
  | { action: "keep" }
  | { action: "clear" }
  | { action: "set"; delayMs: number };

export interface WatchDecision {
  /** Status to report, or null when it does not change. */
  status: "lost" | "ready" | null;
  /** Open the camera now. The host must report the outcome. */
  startNow: boolean;
  timer: RetryTimer;
}

/** First retry after a failed start. */
export const RETRY_BASE_MS = 1_000;
/** Longest wait between retries. */
export const RETRY_MAX_MS = 30_000;
/** Retry interval while lost and no start has failed yet. */
export const LOST_POLL_MS = 10_000;

/** Delay before the retry that follows the given number of failed starts. */
export function retryDelay(failures: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, failures - 1), RETRY_MAX_MS);
}

const IDLE: WatchDecision = { status: null, startNow: false, timer: { action: "keep" } };

export interface CameraWatch {
  handle(event: WatchEvent): WatchDecision;
}

export function createCameraWatch(): CameraWatch {
  let lost = false;
  let starting = false;
  let failures = 0;
  // Whether the last device list held a video input; null when unknown.
  let videoInput: boolean | null = true;

  function enterLost(input: boolean | null): WatchDecision {
    lost = true;
    starting = false;
    failures = 0;
    videoInput = input;
    return { status: "lost", startNow: false, timer: { action: "set", delayMs: LOST_POLL_MS } };
  }

  function beginStart(): WatchDecision {
    starting = true;
    return { status: null, startNow: true, timer: { action: "clear" } };
  }

  return {
    handle(event) {
      switch (event.type) {
        case "track-ended":
          return lost ? IDLE : enterLost(null);

        case "devices-changed": {
          if (!lost) return event.hasVideoInput ? IDLE : enterLost(false);
          const arrived = event.hasVideoInput && videoInput !== true;
          videoInput = event.hasVideoInput;
          if (!arrived || starting) return IDLE;
          // A camera that just appeared gets an immediate attempt, whatever
          // the backoff had grown to.
          failures = 0;
          return beginStart();
        }

        case "retry-timer":
          return lost && !starting ? beginStart() : IDLE;

        case "start-succeeded":
          if (!lost || !starting) return IDLE;
          lost = false;
          starting = false;
          failures = 0;
          videoInput = true;
          return { status: "ready", startNow: false, timer: { action: "clear" } };

        case "start-failed":
          if (!lost || !starting) return IDLE;
          starting = false;
          failures += 1;
          return {
            status: null,
            startNow: false,
            timer: { action: "set", delayMs: retryDelay(failures) },
          };
      }
    },
  };
}
