import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("keeps paths on this site, query and hash included", () => {
    for (const path of [
      "/",
      "/tv/join/ABC234",
      "/profile?tab=1",
      "/login?next=/tv/join/ABC234",
      "/library#top",
      "/games/caf%C3%A9",
    ]) {
      expect(safeNextPath(path)).toBe(path);
    }
  });

  it("refuses anything a browser could open as another site", () => {
    for (const value of [
      "//evil.com",
      "/\\evil.com",
      "/\\\\evil.com",
      "\\\\evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      " /library",
      "/library\u0000",
      "/ /evil.com",
    ]) {
      expect(safeNextPath(value)).toBe("/");
    }
  });

  it("answers / for a missing value", () => {
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
  });
});
