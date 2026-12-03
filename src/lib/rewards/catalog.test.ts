import { describe, expect, it } from "vitest";
import { MAX_SCORE, xpForScore } from "./catalog";

describe("xpForScore", () => {
  it("pays a tenth of the score, at least 10 and at most one level", () => {
    expect(xpForScore(0)).toBe(10);
    expect(xpForScore(105)).toBe(10);
    expect(xpForScore(1234)).toBe(123);
    expect(xpForScore(5000)).toBe(500);
    expect(xpForScore(10_009)).toBe(1000);
    expect(xpForScore(MAX_SCORE)).toBe(1000);
  });
});
