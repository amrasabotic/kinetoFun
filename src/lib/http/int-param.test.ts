import { describe, expect, it } from "vitest";
import { intParam } from "./int-param";

const opts = { fallback: 10, min: 1, max: 50 };

describe("intParam", () => {
  it("returns the fallback for values that are not whole numbers", () => {
    expect(intParam("abc", opts)).toBe(10);
    expect(intParam("1.5", opts)).toBe(10);
    expect(intParam("", opts)).toBe(10);
    expect(intParam("   ", opts)).toBe(10);
    expect(intParam(null, opts)).toBe(10);
    expect(intParam(undefined, opts)).toBe(10);
    expect(intParam("NaN", opts)).toBe(10);
    expect(intParam("Infinity", opts)).toBe(10);
  });

  it("clamps to the range", () => {
    expect(intParam("-5", opts)).toBe(1);
    expect(intParam("0", opts)).toBe(1);
    expect(intParam("1e9", opts)).toBe(50);
    expect(intParam("999999999999", opts)).toBe(50);
  });

  it("passes values inside the range", () => {
    expect(intParam("1", opts)).toBe(1);
    expect(intParam("25", opts)).toBe(25);
    expect(intParam("50", opts)).toBe(50);
  });
});
