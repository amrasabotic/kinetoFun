// How long the TV waits before asking again after a failed or refused request.

import { TV_POLL_INTERVAL_MS } from "@/lib/tv/limits";

/** Cap on the backoff applied while the API is unreachable. */
export const MAX_BACKOFF_MS = 15000;

/** Longest wait a server's Retry-After is allowed to impose. */
export const MAX_RETRY_AFTER_MS = 5 * 60 * 1000;

/** Delay that doubles with each consecutive failure, up to the cap. */
export function backoffDelayMs(failures: number): number {
  const steps = Math.min(Math.max(failures, 0), 4);
  return Math.min(TV_POLL_INTERVAL_MS * 2 ** steps, MAX_BACKOFF_MS);
}

/** Seconds from a Retry-After header, or null when absent or not a whole number. */
export function parseRetryAfterSec(value: string | null | undefined): number | null {
  if (!value || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim());
}

/** The backoff, stretched to the server's Retry-After when that asks for longer. */
export function retryDelayMs(failures: number, retryAfterSec?: number | null): number {
  const backoff = backoffDelayMs(failures);
  if (!retryAfterSec) return backoff;
  return Math.max(backoff, Math.min(retryAfterSec * 1000, MAX_RETRY_AFTER_MS));
}
