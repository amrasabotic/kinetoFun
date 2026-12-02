import { describe, expect, it } from "vitest";
import { rateLimit } from "@/lib/auth/rate-limit";
import { addressGate, type TvRoute } from "./address-gate";
import { TV_LIMITS } from "./limits";

const ROUTES: TvRoute[] = ["poll", "claim", "leave"];

describe("address gate", () => {
  it("uses a different bucket for requests that did not prove a secret", () => {
    for (const route of ROUTES) {
      const proven = addressGate(route, "203.0.113.7", true);
      const unproven = addressGate(route, "203.0.113.7", false);
      expect(unproven.key).not.toBe(proven.key);
      expect(unproven.limit.limit).toBeLessThan(proven.limit.limit);
    }
  });

  it("separates addresses", () => {
    expect(addressGate("poll", "198.51.100.1", true).key).not.toBe(
      addressGate("poll", "198.51.100.2", true).key,
    );
  });

  it("keeps a valid credential answerable after a flood of invalid ones", () => {
    for (const route of ROUTES) {
      const ip = `flood-${route}`;
      const failure = addressGate(route, ip, false);
      for (let i = 0; i < failure.limit.limit * 5; i++) {
        rateLimit(failure.key, failure.limit.limit, failure.limit.windowMs);
      }
      expect(rateLimit(failure.key, failure.limit.limit, failure.limit.windowMs).ok).toBe(false);

      const proven = addressGate(route, ip, true);
      expect(rateLimit(proven.key, proven.limit.limit, proven.limit.windowMs).ok).toBe(true);
    }
  });

  it("keeps the failure buckets within the credentialed ones", () => {
    expect(TV_LIMITS.claimFailureIp.limit).toBeLessThan(TV_LIMITS.claimIp.limit);
    expect(TV_LIMITS.leaveFailureIp.limit).toBeLessThan(TV_LIMITS.leaveIp.limit);
    expect(TV_LIMITS.pollAnonymousIp.limit).toBeLessThan(TV_LIMITS.pollIp.limit);
  });
});
