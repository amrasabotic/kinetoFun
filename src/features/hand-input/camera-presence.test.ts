import { describe, expect, it } from "vitest";
import { createCameraPresence } from "./camera-presence";

describe("createCameraPresence", () => {
  it("does not reload when a camera is there from the start", () => {
    const update = createCameraPresence();
    expect([true, true, true].map(update)).toEqual(
      Array(3).fill({ cameraMissing: false, reloadFrame: false }),
    );
  });

  it("shows the message while no camera is present", () => {
    const update = createCameraPresence();
    expect([false, false].map(update).every((d) => d.cameraMissing && !d.reloadFrame)).toBe(true);
  });

  it("reloads once when the camera returns, however many events follow", () => {
    const update = createCameraPresence();
    update(true);
    update(false);
    const returned = [true, true, true, true].map(update);
    expect(returned.map((d) => d.reloadFrame)).toEqual([true, false, false, false]);
    expect(returned.every((d) => !d.cameraMissing)).toBe(true);
  });

  it("reloads for a camera that appears after the page opened without one", () => {
    const update = createCameraPresence();
    expect(update(false).cameraMissing).toBe(true);
    expect(update(true)).toEqual({ cameraMissing: false, reloadFrame: true });
  });

  it("reloads once for each return", () => {
    const update = createCameraPresence();
    const reloads = [true, false, true, false, false, true, true].map((has) => update(has).reloadFrame);
    expect(reloads).toEqual([false, false, true, false, false, true, false]);
  });
});
