import { describe, expect, it } from "vitest";
import { isValidDeviceKey } from "./device-key-format";
import { generateAnonymousDeviceKey } from "./pairing";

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
