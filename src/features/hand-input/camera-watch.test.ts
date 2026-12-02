import { describe, expect, it } from "vitest";
import {
  LOST_POLL_MS,
  RETRY_MAX_MS,
  createCameraWatch,
  retryDelay,
  type WatchDecision,
  type WatchEvent,
} from "./camera-watch";

const unplugged: WatchEvent = { type: "devices-changed", hasVideoInput: false };
const plugged: WatchEvent = { type: "devices-changed", hasVideoInput: true };

function feed(watch: ReturnType<typeof createCameraWatch>, events: WatchEvent[]): WatchDecision[] {
  return events.map((event) => watch.handle(event));
}

const startsOf = (decisions: WatchDecision[]) => decisions.filter((d) => d.startNow).length;

function expectIdle(decision: WatchDecision) {
  expect(decision).toEqual({ status: null, startNow: false, timer: { action: "keep" } });
}

describe("retryDelay", () => {
  it("doubles from one second and stops at the cap", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(retryDelay)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, RETRY_MAX_MS, RETRY_MAX_MS, RETRY_MAX_MS,
    ]);
  });
});

describe("createCameraWatch", () => {
  it("reports a lost camera and starts a slow retry timer when the track ends", () => {
    const watch = createCameraWatch();
    expect(watch.handle({ type: "track-ended" })).toEqual({
      status: "lost",
      startNow: false,
      timer: { action: "set", delayMs: LOST_POLL_MS },
    });
  });

  it("does nothing while the camera is fine", () => {
    const watch = createCameraWatch();
    feed(watch, [plugged, plugged, { type: "retry-timer" }, { type: "start-failed" }, { type: "start-succeeded" }]).forEach(
      expectIdle,
    );
  });

  it("treats a device list without a video input as a lost camera", () => {
    const watch = createCameraWatch();
    expect(watch.handle(unplugged).status).toBe("lost");
  });

  it("ignores a second loss report while already lost", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expectIdle(watch.handle({ type: "track-ended" }));
    expectIdle(watch.handle(unplugged));
  });

  it("starts once when the camera is plugged back in, then reports ready", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expectIdle(watch.handle(unplugged));

    expect(watch.handle(plugged)).toEqual({ status: null, startNow: true, timer: { action: "clear" } });
    expect(watch.handle({ type: "start-succeeded" })).toEqual({
      status: "ready",
      startNow: false,
      timer: { action: "clear" },
    });
  });

  it("starts at most once for a storm of device change events", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    watch.handle(unplugged);
    const storm = feed(watch, Array.from({ length: 50 }, () => plugged));
    expect(startsOf(storm)).toBe(1);
    expect(storm[0].startNow).toBe(true);
  });

  it("starts at most once when the device list flaps while a start is in flight", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    const flapping = feed(watch, [plugged, unplugged, plugged, unplugged, plugged, plugged]);
    expect(startsOf(flapping)).toBe(1);
  });

  it("does not start when a device change still shows no camera", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    feed(watch, [unplugged, unplugged, unplugged]).forEach(expectIdle);
  });

  it("retries a failed start with a growing delay, one start per timer", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expect(watch.handle(plugged).startNow).toBe(true);

    const delays: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const failed = watch.handle({ type: "start-failed" });
      expect(failed.status).toBeNull();
      if (failed.timer.action !== "set") throw new Error("expected a retry timer");
      delays.push(failed.timer.delayMs);
      expect(watch.handle({ type: "retry-timer" })).toEqual({
        status: null,
        startNow: true,
        timer: { action: "clear" },
      });
    }
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
  });

  it("keeps showing lost while starts fail", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    watch.handle(plugged);
    expect(watch.handle({ type: "start-failed" }).status).toBeNull();
  });

  it("leaves the backoff timer alone when device events repeat after a failed start", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    watch.handle(plugged);
    watch.handle({ type: "start-failed" });
    feed(watch, [plugged, plugged, plugged]).forEach(expectIdle);
  });

  it("does not start twice when the retry timer fires during a start", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expect(watch.handle({ type: "retry-timer" }).startNow).toBe(true);
    expectIdle(watch.handle({ type: "retry-timer" }));
    expectIdle(watch.handle(plugged));
  });

  it("recovers on the slow timer when no device change is ever reported", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expect(watch.handle({ type: "retry-timer" }).startNow).toBe(true);
    expect(watch.handle({ type: "start-succeeded" }).status).toBe("ready");
  });

  it("starts at once when a camera appears after the backoff had grown", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    watch.handle(unplugged);
    for (let i = 0; i < 6; i += 1) {
      watch.handle({ type: "retry-timer" });
      watch.handle({ type: "start-failed" });
    }

    expect(watch.handle(plugged).startNow).toBe(true);
    const failed = watch.handle({ type: "start-failed" });
    expect(failed.timer).toEqual({ action: "set", delayMs: 1_000 });
  });

  it("handles a camera that comes back and leaves again", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    watch.handle(unplugged);
    watch.handle(plugged);
    expect(watch.handle({ type: "start-succeeded" }).status).toBe("ready");

    expectIdle(watch.handle(plugged));

    expect(watch.handle({ type: "track-ended" }).status).toBe("lost");
    watch.handle(unplugged);
    expect(watch.handle(plugged).startNow).toBe(true);
    expect(watch.handle({ type: "start-failed" }).timer).toEqual({ action: "set", delayMs: 1_000 });
    expect(watch.handle({ type: "retry-timer" }).startNow).toBe(true);
    expect(watch.handle({ type: "start-succeeded" }).status).toBe("ready");
  });

  it("ignores a late result when no start is in flight", () => {
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expectIdle(watch.handle({ type: "start-succeeded" }));
    expectIdle(watch.handle({ type: "start-failed" }));
  });

  it("tries again when the device list still shows a camera after the track ended", () => {
    // The camera may have been taken by another program rather than unplugged.
    const watch = createCameraWatch();
    watch.handle({ type: "track-ended" });
    expect(watch.handle(plugged).startNow).toBe(true);
  });
});
