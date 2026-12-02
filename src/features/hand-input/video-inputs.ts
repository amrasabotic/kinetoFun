// Reports whether the browser lists a video input, now and whenever the list
// changes.

export type DeviceSource = Pick<
  MediaDevices,
  "enumerateDevices" | "addEventListener" | "removeEventListener"
>;

/**
 * Calls `onChange` with the current answer after every device change, and once
 * at the start when `initial` is set. Lookups can finish out of order, so only
 * the newest one is reported. Returns a function that stops reporting.
 */
export function watchVideoInputs(
  source: DeviceSource,
  onChange: (hasVideoInput: boolean) => void,
  { initial = false }: { initial?: boolean } = {},
): () => void {
  let stopped = false;
  let latest = 0;

  const check = async () => {
    const mine = ++latest;
    let devices: MediaDeviceInfo[];
    try {
      devices = await source.enumerateDevices();
    } catch {
      // The list is unavailable; keep the last known state.
      return;
    }
    if (stopped || mine !== latest) return;
    onChange(devices.some((device) => device.kind === "videoinput"));
  };

  source.addEventListener("devicechange", check);
  if (initial) void check();

  return () => {
    stopped = true;
    source.removeEventListener("devicechange", check);
  };
}
