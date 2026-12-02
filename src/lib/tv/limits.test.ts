import { describe, expect, it } from "vitest";
import { TV_LIMITS, TV_NORMAL_RATE, TV_POLL_INTERVAL_MS } from "./limits";

const perMinute = (limit: { limit: number; windowMs: number }) =>
  (limit.limit * 60_000) / limit.windowMs;

describe("pairing rate limits", () => {
  it("polls every two seconds, thirty a minute", () => {
    expect(TV_POLL_INTERVAL_MS).toBe(2000);
    expect(TV_NORMAL_RATE.pollsPerMinute).toBe(30);
  });

  it("allow at least three times the normal rate for one unit", () => {
    expect(perMinute(TV_LIMITS.pollCode)).toBeGreaterThanOrEqual(3 * TV_NORMAL_RATE.pollsPerMinute);
    expect(TV_LIMITS.claimCode.limit).toBeGreaterThanOrEqual(3 * TV_NORMAL_RATE.claimsPerFiveMinutes);
    expect(TV_LIMITS.leaveCode.limit).toBeGreaterThanOrEqual(3 * TV_NORMAL_RATE.leavesPerFiveMinutes);
  });

  it("let ten units behind one address run at three times the normal rate", () => {
    const units = 10;
    expect(perMinute(TV_LIMITS.pollIp)).toBeGreaterThanOrEqual(units * 3 * TV_NORMAL_RATE.pollsPerMinute);
    expect(TV_LIMITS.claimIp.limit).toBeGreaterThanOrEqual(units * 3 * TV_NORMAL_RATE.claimsPerFiveMinutes);
    expect(TV_LIMITS.leaveIp.limit).toBeGreaterThanOrEqual(units * 3 * TV_NORMAL_RATE.leavesPerFiveMinutes);
  });

  it("keeps the per-address limit above the per-code limit", () => {
    expect(TV_LIMITS.pollIp.limit).toBeGreaterThan(TV_LIMITS.pollCode.limit);
    expect(TV_LIMITS.claimIp.limit).toBeGreaterThan(TV_LIMITS.claimCode.limit);
    expect(TV_LIMITS.leaveIp.limit).toBeGreaterThan(TV_LIMITS.leaveCode.limit);
  });
});
