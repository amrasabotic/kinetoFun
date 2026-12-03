import { describe, expect, it } from "vitest";
import { isValidDeviceKey } from "./device-key-format";
import {
  PAIRING_MAX_AGE_MS,
  generateAnonymousDeviceKey,
  isPairingTooOld,
  tvSessionLifetimeSeconds,
} from "./pairing";

const DAY_MS = 24 * 60 * 60 * 1000;
const APPROVED = Date.parse("2026-01-01T00:00:00Z");

describe("pairing age", () => {
  it("ends a pairing at exactly 90 days", () => {
    expect(PAIRING_MAX_AGE_MS).toBe(90 * DAY_MS);
    expect(isPairingTooOld(new Date(APPROVED), APPROVED + 90 * DAY_MS)).toBe(true);
    expect(isPairingTooOld(new Date(APPROVED), APPROVED + 90 * DAY_MS - 1)).toBe(false);
    expect(isPairingTooOld(new Date(APPROVED).toISOString(), APPROVED + DAY_MS)).toBe(false);
  });

  it("treats a pairing without an approval time as too old", () => {
    expect(isPairingTooOld(null, APPROVED)).toBe(true);
  });

  it("gives a TV sign-in the normal week until the pairing's end is nearer", () => {
    const after = (ms: number) => tvSessionLifetimeSeconds(new Date(APPROVED), APPROVED + ms);
    expect(after(0)).toBe(7 * 24 * 60 * 60);
    expect(after(85 * DAY_MS)).toBe(5 * 24 * 60 * 60);
    expect(after(89 * DAY_MS + 23 * 60 * 60 * 1000)).toBe(60 * 60);
  });

  it("never mints a TV sign-in under a minute", () => {
    expect(tvSessionLifetimeSeconds(new Date(APPROVED), APPROVED + 90 * DAY_MS)).toBe(60);
    expect(tvSessionLifetimeSeconds(new Date(APPROVED), APPROVED + 200 * DAY_MS)).toBe(60);
    expect(tvSessionLifetimeSeconds(null, APPROVED)).toBe(60);
  });
});

describe("device key format", () => {
  it("accepts letters, digits, underscore and hyphen between 3 and 64 characters", () => {
    for (const key of ["abc", "KF-TV-001", "kf_tv_web_x", "a".repeat(64)]) {
      expect(isValidDeviceKey(key)).toBe(true);
    }
  });

  it("refuses everything else", () => {
    for (const key of ["", "ab", "a".repeat(65), "has space", "dot.dot", "semi;colon", "new\nline", "unicodé"]) {
      expect(isValidDeviceKey(key)).toBe(false);
    }
  });

  it("is satisfied by every generated anonymous key", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(isValidDeviceKey(generateAnonymousDeviceKey())).toBe(true);
    }
  });
});
