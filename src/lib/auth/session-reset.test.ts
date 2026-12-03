import { describe, expect, it } from "vitest";
import { isStaleSession, sessionResetTarget } from "./session-reset";

describe("isStaleSession", () => {
  it("is stale when the server no longer knows a signed cookie's user", () => {
    expect(isStaleSession({ role: "user" }, null)).toBe(true);
    expect(isStaleSession({}, null)).toBe(true);
  });

  it("is stale when the superadmin claim does not match the account", () => {
    expect(isStaleSession({ role: "superadmin" }, { role: "user" })).toBe(true);
    expect(isStaleSession({ role: "superadmin" }, { role: "admin" })).toBe(true);
    expect(isStaleSession({ role: "user" }, { role: "superadmin" })).toBe(true);
    expect(isStaleSession({ role: "admin" }, { role: "superadmin" })).toBe(true);
  });

  it("keeps a session whose user or admin claim is outdated", () => {
    expect(isStaleSession({ role: "user" }, { role: "admin" })).toBe(false);
    expect(isStaleSession({ role: "admin" }, { role: "user" })).toBe(false);
    expect(isStaleSession({}, { role: "admin" })).toBe(false);
  });

  it("is not stale when the role matches", () => {
    expect(isStaleSession({ role: "superadmin" }, { role: "superadmin" })).toBe(false);
    expect(isStaleSession({ role: "user" }, { role: "user" })).toBe(false);
    expect(isStaleSession({}, { role: "user" })).toBe(false);
  });

  it("is not stale without a cookie", () => {
    expect(isStaleSession(null, null)).toBe(false);
    expect(isStaleSession(null, { role: "user" })).toBe(false);
  });
});

describe("sessionResetTarget", () => {
  it("keeps the login or sign-up page asked for, with its query", () => {
    expect(sessionResetTarget("/login?next=/tv/join/ABC234")).toBe("/login?next=/tv/join/ABC234");
    expect(sessionResetTarget("/login")).toBe("/login");
    expect(sessionResetTarget("/signup?next=/library")).toBe("/signup?next=/library");
  });

  it("sends anything else to the login page", () => {
    for (const next of [null, "", "/library", "/", "//evil.com", "https://evil.com/login", "/\\evil.com", "/login/../library", "/loginx"]) {
      expect(sessionResetTarget(next)).toBe("/login");
    }
  });

  it("returns the normalised path", () => {
    expect(sessionResetTarget("/library/../login?next=/x")).toBe("/login?next=/x");
  });
});
