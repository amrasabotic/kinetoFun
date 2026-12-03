// Guard for the last active superadmin: a change that would leave the platform
// without one is refused.

export class LastSuperadminError extends Error {
  constructor() {
    super("At least one active superadmin must remain.");
    this.name = "LastSuperadminError";
  }
}

export type SuperadminChange =
  | { kind: "role"; role: "user" | "admin" | "superadmin" }
  | { kind: "active"; active: boolean }
  | { kind: "delete" };

/**
 * `activeSuperadminIds` is every account that is a superadmin and not
 * deactivated, read under a lock. True when the change takes the target out of
 * that set and nobody else remains in it.
 */
export function wouldRemoveLastSuperadmin(
  activeSuperadminIds: readonly string[],
  targetId: string,
  change: SuperadminChange,
): boolean {
  if (!activeSuperadminIds.includes(targetId)) return false;

  const removesPower =
    change.kind === "delete" ||
    (change.kind === "role" && change.role !== "superadmin") ||
    (change.kind === "active" && !change.active);
  if (!removesPower) return false;

  return !activeSuperadminIds.some((id) => id !== targetId);
}
