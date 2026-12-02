// Camera + MediaPipe hand landmarker for TV screens.
//
// Tracks a single hand: menus follow one person, and every extra hand costs
// inference time a Raspberry Pi does not have. Reports the index fingertip in
// raw camera coordinates (0–1, not mirrored); mapping it onto the screen is the
// caller's job.

import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { HAND_MODEL_URL, MEDIAPIPE_WASM_URL } from "./assets";
import { createCameraWatch, type WatchEvent } from "./camera-watch";
import { createFramePacer } from "./frame-pacing";
import { watchVideoInputs } from "./video-inputs";

/** `lost` is a camera that worked and was then unplugged or taken away. */
export type TrackerStatus = "loading" | "ready" | "denied" | "no-camera" | "error" | "lost";

export interface HandSample {
  present: boolean;
  /** Index fingertip, camera space (0–1). Only meaningful when `present`. */
  x: number;
  y: number;
  /** Handedness confidence of the detected hand (0–1). */
  score: number;
  /** Time spent inside `detectForVideo` for this frame. */
  inferenceMs: number;
  timestamp: number;
}

export type Delegate = "GPU" | "CPU";

interface StartOptions {
  video: HTMLVideoElement;
  onSample: (sample: HandSample) => void;
  onStatus: (status: TrackerStatus) => void;
  /** Which backend the model ended up on; CPU means WebGL was unavailable. */
  onDelegate?: (delegate: Delegate) => void;
  /** Called once for every new camera frame, before the pacer decides whether to run inference. */
  onFrame?: () => void;
  /** Upper bound on inference rate; the camera may deliver fewer frames. */
  maxFps?: number;
}

const INDEX_TIP = 8;

function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: "user",
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
    },
  });
}

function cameraErrorStatus(err: unknown): TrackerStatus {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "NotReadableError" || name === "OverconstrainedError") {
    return "no-camera";
  }
  return "error";
}

async function createLandmarker(): Promise<{ landmarker: HandLandmarker; delegate: Delegate }> {
  // Loaded on demand so the ~1 MB bundle only reaches browsers that show a
  // TV screen, never the desktop pages.
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

  const options = (delegate: Delegate) => ({
    baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
    runningMode: "VIDEO" as const,
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });

  try {
    return { landmarker: await HandLandmarker.createFromOptions(vision, options("GPU")), delegate: "GPU" };
  } catch {
    // No usable WebGL (some Pi images, software rendering): the CPU path is
    // slower but still interactive.
    return { landmarker: await HandLandmarker.createFromOptions(vision, options("CPU")), delegate: "CPU" };
  }
}

/** Starts the camera and tracking loop. Returns a function that stops both. */
export function startHandTracker({
  video,
  onSample,
  onStatus,
  onDelegate,
  onFrame,
  maxFps = 30,
}: StartOptions): () => void {
  let alive = true;
  let stream: MediaStream | null = null;
  let landmarker: HandLandmarker | null = null;
  let frameHandle = 0;
  let lastVideoTime = -1;
  const shouldInfer = createFramePacer(maxFps);
  const useVideoFrames = "requestVideoFrameCallback" in HTMLVideoElement.prototype;

  // Camera loss and recovery. The rules live in camera-watch; this part only
  // wires browser events to them and carries out each decision.
  const watch = createCameraWatch();
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let unbindTrack: (() => void) | null = null;
  let stopWatchingInputs: (() => void) | null = null;

  const scheduleNext = () => {
    if (!alive) return;
    frameHandle = useVideoFrames
      ? video.requestVideoFrameCallback(detect)
      : requestAnimationFrame(detect);
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  };

  // Releasing the camera matters: a game iframe opened next needs it, and a
  // camera that was unplugged must not keep a dead stream attached.
  function releaseCamera() {
    if (useVideoFrames) video.cancelVideoFrameCallback(frameHandle);
    else cancelAnimationFrame(frameHandle);
    unbindTrack?.();
    unbindTrack = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    lastVideoTime = -1;
  }

  function dispatch(event: WatchEvent) {
    if (!alive) return;
    const decision = watch.handle(event);

    if (decision.timer.action !== "keep") clearRetryTimer();
    if (decision.timer.action === "set") {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        dispatch({ type: "retry-timer" });
      }, decision.timer.delayMs);
    }

    if (decision.status === "lost") releaseCamera();
    if (decision.status) onStatus(decision.status);
    if (decision.startNow) void recoverCamera();
  }

  function watchStream(current: MediaStream) {
    const track = current.getVideoTracks()[0];
    if (!track) return;
    const onEnded = () => dispatch({ type: "track-ended" });
    track.addEventListener("ended", onEnded);
    unbindTrack = () => track.removeEventListener("ended", onEnded);
    // The camera may already be gone by the time the stream is watched.
    if (track.readyState === "ended") queueMicrotask(onEnded);
  }

  async function recoverCamera() {
    let next: MediaStream | null = null;
    try {
      next = await openCamera();
      if (!alive) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = next;
      video.srcObject = next;
      await video.play();
    } catch {
      next?.getTracks().forEach((t) => t.stop());
      if (stream === next) stream = null;
      if (alive) video.srcObject = null;
      dispatch({ type: "start-failed" });
      return;
    }

    if (!alive || !next) return;
    watchStream(next);
    dispatch({ type: "start-succeeded" });
    scheduleNext();
  }

  // Pacing uses the camera's own clock: the callback time is aligned to the
  // display refresh, so frames near a refresh boundary would alternate between
  // short and long gaps.
  function detect(_callbackTime?: number, metadata?: VideoFrameCallbackMetadata) {
    if (!alive || !landmarker) return;
    const now = performance.now();

    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      onFrame?.();

      if (shouldInfer((metadata?.mediaTime ?? video.currentTime) * 1000)) {
        const result = landmarker.detectForVideo(video, now);
        const inferenceMs = performance.now() - now;
        const hand = result.landmarks[0];

        onSample(
          hand
            ? {
                present: true,
                x: hand[INDEX_TIP].x,
                y: hand[INDEX_TIP].y,
                score: result.handedness[0]?.[0]?.score ?? 0,
                inferenceMs,
                timestamp: now,
              }
            : { present: false, x: 0, y: 0, score: 0, inferenceMs, timestamp: now },
        );
      }
    }

    scheduleNext();
  }

  async function init() {
    onStatus("loading");

    // Camera and model load in parallel; the model is the slow part on a cold
    // cache, and a missing camera should be reported without waiting for it.
    const cameraPromise = openCamera()
      .then((s) => ({ ok: true as const, stream: s }))
      .catch((err: unknown) => ({ ok: false as const, err }));

    const modelPromise = createLandmarker()
      .then((created) => ({ ok: true as const, ...created }))
      .catch((err: unknown) => ({ ok: false as const, err }));

    const camera = await cameraPromise;
    if (!camera.ok) {
      if (alive) onStatus(cameraErrorStatus(camera.err));
      void modelPromise.then((m) => m.ok && m.landmarker.close());
      return;
    }
    stream = camera.stream;
    if (!alive) {
      stream.getTracks().forEach((t) => t.stop());
      void modelPromise.then((m) => m.ok && m.landmarker.close());
      return;
    }

    const model = await modelPromise;
    if (!model.ok) {
      console.error("[hand-input] hand model failed to load", model.err);
      if (alive) onStatus("error");
      return;
    }
    landmarker = model.landmarker;
    if (!alive) {
      landmarker.close();
      return;
    }
    onDelegate?.(model.delegate);

    try {
      video.srcObject = stream;
      await video.play();
    } catch (err) {
      console.error("[hand-input] camera preview failed to start", err);
      if (alive) onStatus("error");
      return;
    }

    if (!alive) return;
    onStatus("ready");
    scheduleNext();

    // Watching starts once the camera works: a camera that never opened is
    // reported by its start error instead.
    watchStream(camera.stream);
    stopWatchingInputs = watchVideoInputs(navigator.mediaDevices, (hasVideoInput) =>
      dispatch({ type: "devices-changed", hasVideoInput }),
    );
  }

  void init();

  return () => {
    alive = false;
    clearRetryTimer();
    stopWatchingInputs?.();
    releaseCamera();
    landmarker?.close();
  };
}
