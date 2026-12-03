// Per-account limits on the routes a player writes through while playing.
// Real use stays far below them: a game starts and ends one session, and the
// other writes follow clicks. They bound what a script in a loop can do to the
// leaderboard and the database.

import type { NextResponse } from "next/server";
import { tooManyRequests } from "@/lib/auth/http";
import { rateLimit } from "@/lib/auth/rate-limit";

const FIVE_MINUTES_MS = 5 * 60 * 1000;

/** Allowed requests per account in five minutes. */
export const PLAYER_WRITE_LIMITS = {
  "game-session": 30,
  "session-end": 60,
  score: 30,
  achievements: 30,
  rating: 30,
  favorites: 60,
  shop: 30,
} as const;

export type PlayerWrite = keyof typeof PLAYER_WRITE_LIMITS;

/** A ready 429 when the account is over its limit for `action`, otherwise null. */
export function playerWriteLimited(action: PlayerWrite, userId: string): NextResponse | null {
  const gate = rateLimit(`${action}:user:${userId}`, PLAYER_WRITE_LIMITS[action], FIVE_MINUTES_MS);
  return gate.ok ? null : tooManyRequests(gate.retryAfterSec);
}
