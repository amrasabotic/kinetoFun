import { describe, expect, it } from "vitest";
import { maskEmail } from "./format";

describe("maskEmail", () => {
  it("keeps the first character and the domain", () => {
    expect(maskEmail("ada@example.com")).toBe("a***@example.com");
    expect(maskEmail("x@y.io")).toBe("x***@y.io");
  });

  it("masks a value without a domain entirely", () => {
    expect(maskEmail("not-an-email")).toBe("***");
    expect(maskEmail("")).toBe("***");
    expect(maskEmail("@example.com")).toBe("***");
  });

  it("uses the last @ as the domain separator", () => {
    expect(maskEmail("a@b@example.com")).toBe("a***@example.com");
  });
});
