import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

// The limiter keeps its state in the module, so each test loads a fresh copy.
async function loadLimiter() {
  vi.resetModules();
  return import("./rate-limit");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("rateLimit", () => {
  it("keeps a long window blocked when a short-window key runs the sweep", async () => {
    const { rateLimit } = await loadLimiter();
    for (let i = 0; i < 3; i++) expect(rateLimit("login:email:a", 3, 15 * MINUTE).ok).toBe(true);
    expect(rateLimit("login:email:a", 3, 15 * MINUTE).ok).toBe(false);

    vi.advanceTimersByTime(2 * MINUTE);
    // More than a minute since the last sweep, so this call sweeps every key.
    expect(rateLimit("tv-poll:ip:203.0.113.7", 1200, MINUTE).ok).toBe(true);

    expect(rateLimit("login:email:a", 3, 15 * MINUTE).ok).toBe(false);
  });

  it("allows a key again once its own window has passed", async () => {
    const { rateLimit } = await loadLimiter();
    expect(rateLimit("k", 2, 10 * MINUTE)).toEqual({ ok: true, remaining: 1, retryAfterSec: 0 });
    expect(rateLimit("k", 2, 10 * MINUTE)).toEqual({ ok: true, remaining: 0, retryAfterSec: 0 });
    expect(rateLimit("k", 2, 10 * MINUTE).ok).toBe(false);

    vi.advanceTimersByTime(10 * MINUTE - 1);
    expect(rateLimit("k", 2, 10 * MINUTE).ok).toBe(false);
    vi.advanceTimersByTime(1);
    expect(rateLimit("k", 2, 10 * MINUTE).ok).toBe(true);
  });

  it("does not record blocked attempts", async () => {
    const { rateLimit } = await loadLimiter();
    expect(rateLimit("k", 1, MINUTE).ok).toBe(true);
    vi.advanceTimersByTime(30 * SECOND);
    expect(rateLimit("k", 1, MINUTE).ok).toBe(false);
    vi.advanceTimersByTime(30 * SECOND);
    expect(rateLimit("k", 1, MINUTE).ok).toBe(true);
  });

  it("reports when to retry", async () => {
    const { rateLimit } = await loadLimiter();
    rateLimit("k", 2, MINUTE);
    vi.advanceTimersByTime(10 * SECOND);
    rateLimit("k", 2, MINUTE);
    vi.advanceTimersByTime(10 * SECOND);
    expect(rateLimit("k", 2, MINUTE)).toEqual({ ok: false, remaining: 0, retryAfterSec: 40 });
  });

  it("forgets a key on reset", async () => {
    const { rateLimit, rateLimitReset } = await loadLimiter();
    rateLimit("k", 1, MINUTE);
    expect(rateLimit("k", 1, MINUTE).ok).toBe(false);
    rateLimitReset("k");
    expect(rateLimit("k", 1, MINUTE).ok).toBe(true);
  });

  it("keeps long keys apart", async () => {
    const { rateLimit, rateLimitReset } = await loadLimiter();
    const a = `login:email:${"a".repeat(5000)}@example.com`;
    const b = `login:email:${"b".repeat(5000)}@example.com`;
    expect(rateLimit(a, 1, MINUTE).ok).toBe(true);
    expect(rateLimit(a, 1, MINUTE).ok).toBe(false);
    expect(rateLimit(b, 1, MINUTE).ok).toBe(true);
    rateLimitReset(a);
    expect(rateLimit(a, 1, MINUTE).ok).toBe(true);
  });
});

describe("key cap", () => {
  it("evicts the least recently used keys and warns once", async () => {
    const { rateLimit, RATE_LIMIT_MAX_KEYS } = await loadLimiter();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    rateLimit("oldest", 1, MINUTE);
    rateLimit("attacked", 1, MINUTE);
    for (let i = 2; i < RATE_LIMIT_MAX_KEYS; i++) rateLimit(`fill-${i}`, 1, MINUTE);

    // A blocked attempt counts as use, so the key under attack moves to the back.
    expect(rateLimit("attacked", 1, MINUTE).ok).toBe(false);

    rateLimit("new-1", 1, MINUTE);
    rateLimit("new-2", 1, MINUTE);

    expect(rateLimit("oldest", 1, MINUTE).ok).toBe(true);
    expect(rateLimit("attacked", 1, MINUTE).ok).toBe(false);
    expect(rateLimit("new-1", 1, MINUTE).ok).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("sweeps expired keys before evicting live ones", async () => {
    const { rateLimit, RATE_LIMIT_MAX_KEYS } = await loadLimiter();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    rateLimit("live", 1, 60 * MINUTE);
    for (let i = 1; i < RATE_LIMIT_MAX_KEYS; i++) rateLimit(`short-${i}`, 1, SECOND);
    vi.advanceTimersByTime(2 * SECOND);

    rateLimit("new", 1, MINUTE);

    expect(rateLimit("live", 1, 60 * MINUTE).ok).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});
