// Rate limits for the pairing API. Free of server imports so the client can
// share the poll interval the limits are sized against.

export const TV_POLL_INTERVAL_MS = 2000;

const MINUTE_MS = 60 * 1000;
const FIVE_MINUTES_MS = 5 * MINUTE_MS;

/** What one healthy unit does, per window. The limits below leave at least 3x headroom. */
export const TV_NORMAL_RATE = {
  pollsPerMinute: MINUTE_MS / TV_POLL_INTERVAL_MS,
  // One claim per pairing or reboot, plus one retry when a stored secret is
  // being migrated to the cookie.
  claimsPerFiveMinutes: 2,
  leavesPerFiveMinutes: 2,
} as const;

export interface TvLimit {
  limit: number;
  windowMs: number;
}

export const TV_LIMITS = {
  // Per session code, counted only for requests that proved the secret, so a
  // stranger who can see the code on screen cannot use up the TV's budget.
  pollCode: { limit: 120, windowMs: MINUTE_MS },
  // Per address, for requests that carry a TV credential. Sized for about forty
  // units behind one router at the normal rate.
  pollIp: { limit: 1200, windowMs: MINUTE_MS },
  // Per address, for requests that did not prove a secret (a phone checking a
  // code, an unknown code, a wrong secret).
  pollAnonymousIp: { limit: 120, windowMs: MINUTE_MS },
  // A school switching on many units at once claims from one address. Counted
  // only after the secret is proven.
  claimIp: { limit: 300, windowMs: FIVE_MINUTES_MS },
  claimCode: { limit: 10, windowMs: FIVE_MINUTES_MS },
  leaveIp: { limit: 300, windowMs: FIVE_MINUTES_MS },
  leaveCode: { limit: 10, windowMs: FIVE_MINUTES_MS },
  // Per address, for claim and leave requests that did not prove a secret.
  claimFailureIp: { limit: 60, windowMs: FIVE_MINUTES_MS },
  leaveFailureIp: { limit: 60, windowMs: FIVE_MINUTES_MS },
  // Per account, for the TVs list and Disconnect in Settings: clicks, so this
  // only bounds a script in a loop.
  pairingsUser: { limit: 60, windowMs: FIVE_MINUTES_MS },
} satisfies Record<string, TvLimit>;
