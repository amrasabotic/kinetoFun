import { describe, expect, it } from "vitest";
import { clampPage, pageItems } from "./pagination";

describe("pageItems", () => {
  it("lists every page when there are seven or fewer", () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(3, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pageItems(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps seven slots at the start, middle and end of a long range", () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, "gap", 20]);
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, "gap", 20]);
    expect(pageItems(5, 20)).toEqual([1, "gap", 4, 5, 6, "gap", 20]);
    expect(pageItems(10, 20)).toEqual([1, "gap", 9, 10, 11, "gap", 20]);
    expect(pageItems(17, 20)).toEqual([1, "gap", 16, 17, 18, 19, 20]);
    expect(pageItems(20, 20)).toEqual([1, "gap", 16, 17, 18, 19, 20]);
  });

  it("shows a lone skipped page instead of a gap", () => {
    expect(pageItems(4, 8)).toEqual([1, 2, 3, 4, 5, "gap", 8]);
    expect(pageItems(5, 8)).toEqual([1, "gap", 4, 5, 6, 7, 8]);
  });

  it("always includes the current page", () => {
    for (let total = 1; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        expect(pageItems(current, total)).toContain(current);
      }
    }
  });
});

describe("clampPage", () => {
  it("falls back to the first page for missing or invalid values", () => {
    expect(clampPage(null, 5)).toBe(1);
    expect(clampPage("abc", 5)).toBe(1);
    expect(clampPage("0", 5)).toBe(1);
    expect(clampPage("-3", 5)).toBe(1);
  });

  it("caps the page at the last one that exists", () => {
    expect(clampPage("3", 5)).toBe(3);
    expect(clampPage("99", 5)).toBe(5);
    expect(clampPage("2", 0)).toBe(1);
  });
});
