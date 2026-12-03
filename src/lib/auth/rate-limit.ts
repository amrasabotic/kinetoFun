// In-memory sliding-window rate limiter.
//
// No external dependency: state lives in a module-level Map, which is the right
// trade-off for a single Node server (`next start`). Limits are per process: if
// the app is ever scaled horizontally (multiple processes / serverless), move
// this to a shared store (Redis / a Postgres table) so limits are global.

import { createHash } from "node:crypto";

export { clientIp } from "@/lib/http/client-ip";

interface RateLimitResult {
  ok: boolean;
  /** Remaining allowed hits in the current window (0 when blocked). */
  remaining: number;
  /** Seconds until the caller may retry (only meaningful when !ok). */
  retryAfterSec: number;
}

interface Entry {
  /** Each key keeps its own window, so a sweep never shortens another key's. */
  windowMs: number;
  /** Ascending hit timestamps (ms). */
  hits: number[];
}

/** Bounds memory under a flood of distinct keys (addresses, emails). */
export const RATE_LIMIT_MAX_KEYS = 50_000;
const SWEEP_INTERVAL_MS = 60 * 1000;
/** A flood at the cap would otherwise run a full sweep for every new key. */
const CAP_SWEEP_MIN_INTERVAL_MS = 1000;
/** Keys embed client input (an email can be very long); longer ones are hashed. */
const MAX_KEY_LENGTH = 200;

// Insertion order is use order: every call moves its key to the end, so the
// front of the Map holds the least recently used keys.
const store = new Map<string, Entry>();

let lastSweep = Date.now();
let warnedAtCap = false;

function storeKey(key: string): string {
  if (key.length <= MAX_KEY_LENGTH) return key;
  return `sha256:${createHash("sha256").update(key).digest("hex")}`;
}

/** Drop expired hits, each key by its own window, and delete empty keys. */
function sweep(now: number): void {
  lastSweep = now;
  for (const [key, entry] of store) {
    const hits = entry.hits.filter((t) => t > now - entry.windowMs);
    if (hits.length === 0) store.delete(key);
    else entry.hits = hits;
  }
}

/** Called before a new key is added. Evicts the least recently used keys at the cap. */
function makeRoom(now: number): void {
  if (store.size < RATE_LIMIT_MAX_KEYS) return;
  if (now - lastSweep >= CAP_SWEEP_MIN_INTERVAL_MS) sweep(now);
  if (store.size < RATE_LIMIT_MAX_KEYS) return;

  if (!warnedAtCap) {
    warnedAtCap = true;
    console.warn(
      `[rate-limit] ${RATE_LIMIT_MAX_KEYS} keys in use; evicting the least recently used.`,
    );
  }
  for (const key of store.keys()) {
    if (store.size < RATE_LIMIT_MAX_KEYS) break;
    store.delete(key);
  }
}

/**
 * Record an attempt for `key` and report whether it's allowed.
 * Allows at most `limit` hits per rolling `windowMs`. A blocked attempt is not
 * recorded, so it never extends the wait, but it does count as use: a key
 * under attack stays at the end of the eviction order.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (now - lastSweep >= SWEEP_INTERVAL_MS) sweep(now);

  const id = storeKey(key);
  const existing = store.get(id);
  const hits = existing ? existing.hits.filter((t) => t > now - windowMs) : [];
  if (existing) store.delete(id);
  else makeRoom(now);
  store.set(id, { windowMs, hits });

  if (hits.length >= limit) {
    const retryAfterMs = hits[0]! + windowMs - now;
    return { ok: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  hits.push(now);
  return { ok: true, remaining: limit - hits.length, retryAfterSec: 0 };
}

/** Clear a key's history, e.g. after a successful login, so a legitimate user isn't penalised. */
export function rateLimitReset(key: string): void {
  store.delete(storeKey(key));
}
