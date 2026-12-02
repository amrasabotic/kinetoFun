import { describe, expect, it } from "vitest";
import {
  backoffDelayMs,
  MAX_BACKOFF_MS,
  MAX_RETRY_AFTER_MS,
  parseRetryAfterSec,
  retryDelayMs,
} from "./retry-delay";

describe("backoffDelayMs", () => {
  it("doubles with each failure and stops at the cap", () => {
    expect([1, 2, 3, 4, 5, 50].map(backoffDelayMs)).toEqual([4000, 8000, 15000, 15000, 15000, 15000]);
  });

  it("never drops below one poll interval", () => {
    expect(backoffDelayMs(0)).toBe(2000);
    expect(backoffDelayMs(-3)).toBe(2000);
    expect(MAX_BACKOFF_MS).toBe(15000);
  });
});

describe("parseRetryAfterSec", () => {
  it("reads whole seconds only", () => {
    expect(parseRetryAfterSec("30")).toBe(30);
    expect(parseRetryAfterSec(" 7 ")).toBe(7);
    expect(parseRetryAfterSec(null)).toBeNull();
    expect(parseRetryAfterSec("")).toBeNull();
    expect(parseRetryAfterSec("Wed, 21 Oct 2026 07:28:00 GMT")).toBeNull();
    expect(parseRetryAfterSec("-5")).toBeNull();
    expect(parseRetryAfterSec("1.5")).toBeNull();
  });
});

describe("retryDelayMs", () => {
  it("uses the backoff when the server names no delay", () => {
    expect(retryDelayMs(2)).toBe(8000);
    expect(retryDelayMs(2, null)).toBe(8000);
  });

  it("waits at least as long as the server asks", () => {
    expect(retryDelayMs(1, 60)).toBe(60000);
  });

  it("keeps the backoff when it is already longer", () => {
    expect(retryDelayMs(4, 1)).toBe(15000);
  });

  it("caps what a server can impose", () => {
    expect(retryDelayMs(1, 100000)).toBe(MAX_RETRY_AFTER_MS);
  });
});
