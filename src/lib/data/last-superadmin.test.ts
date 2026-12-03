import { describe, expect, it } from "vitest";
import { wouldRemoveLastSuperadmin, LastSuperadminError } from "./last-superadmin";

describe("wouldRemoveLastSuperadmin", () => {
  it("refuses to demote, deactivate or delete the only active superadmin", () => {
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "role", role: "admin" })).toBe(true);
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "role", role: "user" })).toBe(true);
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "active", active: false })).toBe(true);
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "delete" })).toBe(true);
  });

  it("allows the change while another active superadmin remains", () => {
    expect(wouldRemoveLastSuperadmin(["a", "b"], "a", { kind: "role", role: "admin" })).toBe(false);
    expect(wouldRemoveLastSuperadmin(["a", "b"], "a", { kind: "active", active: false })).toBe(false);
    expect(wouldRemoveLastSuperadmin(["a", "b"], "a", { kind: "delete" })).toBe(false);
  });

  it("allows changes that keep superadmin power", () => {
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "role", role: "superadmin" })).toBe(false);
    expect(wouldRemoveLastSuperadmin(["a"], "a", { kind: "active", active: true })).toBe(false);
  });

  it("ignores a target that is not an active superadmin", () => {
    expect(wouldRemoveLastSuperadmin(["a"], "x", { kind: "delete" })).toBe(false);
    expect(wouldRemoveLastSuperadmin([], "x", { kind: "role", role: "user" })).toBe(false);
  });
});

describe("LastSuperadminError", () => {
  it("carries the message the route answers with", () => {
    const err = new LastSuperadminError();
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("At least one active superadmin must remain.");
  });
});
