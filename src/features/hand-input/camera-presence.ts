// Tracks whether the machine has a video input, for screens where the camera
// belongs to someone else (a game running in a frame). Pure; the caller feeds it
// each device list.

export interface PresenceDecision {
  /** No video input is available right now. */
  cameraMissing: boolean;
  /** A camera came back after being missing: reload what needed it, once. */
  reloadFrame: boolean;
}

export function createCameraPresence(): (hasVideoInput: boolean) => PresenceDecision {
  let wasMissing = false;

  return (hasVideoInput) => {
    // Only the missing to present change reloads, so repeated events while the
    // camera stays present never reload again.
    const reloadFrame = wasMissing && hasVideoInput;
    wasMissing = !hasVideoInput;
    return { cameraMissing: wasMissing, reloadFrame };
  };
}
