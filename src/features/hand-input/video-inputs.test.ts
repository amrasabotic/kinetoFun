import { describe, expect, it } from "vitest";
import { watchVideoInputs, type DeviceSource } from "./video-inputs";

type Lookup = { resolve: (kinds: MediaDeviceKind[]) => void; reject: (err: Error) => void };

/** A device source whose lookups finish when the test says so. */
function fakeSource() {
  const target = new EventTarget();
  const lookups: Lookup[] = [];
  const source = {
    enumerateDevices: () =>
      new Promise<MediaDeviceInfo[]>((resolve, reject) => {
        lookups.push({
          resolve: (kinds) => resolve(kinds.map((kind) => ({ kind }) as MediaDeviceInfo)),
          reject,
        });
      }),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  } as unknown as DeviceSource;
  return { source, lookups, fire: () => target.dispatchEvent(new Event("devicechange")) };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("watchVideoInputs", () => {
  it("reports whether a video input is listed after a device change", async () => {
    const { source, lookups, fire } = fakeSource();
    const seen: boolean[] = [];
    watchVideoInputs(source, (has) => seen.push(has));

    fire();
    lookups[0].resolve(["audioinput", "videoinput"]);
    await flush();
    fire();
    lookups[1].resolve(["audioinput"]);
    await flush();

    expect(seen).toEqual([true, false]);
  });

  it("reads the list once at the start only when asked", async () => {
    const quiet = fakeSource();
    watchVideoInputs(quiet.source, () => {});
    expect(quiet.lookups).toHaveLength(0);

    const eager = fakeSource();
    const seen: boolean[] = [];
    watchVideoInputs(eager.source, (has) => seen.push(has), { initial: true });
    eager.lookups[0].resolve([]);
    await flush();
    expect(seen).toEqual([false]);
  });

  it("reports only the newest answer when lookups finish out of order", async () => {
    const { source, lookups, fire } = fakeSource();
    const seen: boolean[] = [];
    watchVideoInputs(source, (has) => seen.push(has));

    fire();
    fire();
    fire();
    lookups[2].resolve(["videoinput"]);
    await flush();
    lookups[0].resolve([]);
    lookups[1].resolve([]);
    await flush();

    expect(seen).toEqual([true]);
  });

  it("keeps quiet when a lookup fails", async () => {
    const { source, lookups, fire } = fakeSource();
    const seen: boolean[] = [];
    watchVideoInputs(source, (has) => seen.push(has));

    fire();
    lookups[0].reject(new Error("unavailable"));
    await flush();

    expect(seen).toEqual([]);
  });

  it("stops reporting after it is stopped, including lookups in flight", async () => {
    const { source, lookups, fire } = fakeSource();
    const seen: boolean[] = [];
    const stop = watchVideoInputs(source, (has) => seen.push(has));

    fire();
    stop();
    lookups[0].resolve(["videoinput"]);
    await flush();
    fire();

    expect(seen).toEqual([]);
    expect(lookups).toHaveLength(1);
  });
});
