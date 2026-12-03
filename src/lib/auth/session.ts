// Cookie-backed session management. The signed JWT is stored in an httpOnly
// cookie so client-side JavaScript can never read it (the preferred storage
// from the task spec). These helpers may only run in Route Handlers / Server
// Functions, because `cookies()` can only *write* there.
//
// Sessions are also tracked server-side (a row per session in `auth_sessions`,
// keyed by the JWT's `sid` claim) so they can be revoked: logout deletes the
// row, "sign out everywhere" deletes them all, and the DAL rejects any token
// whose row is gone or expired.

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { authConfig, cookieOptions } from "./config";
import { signToken, verifyToken } from "./jwt";
import { getSessionRepository } from "./session-repository";
import { endTvPairingsForUser } from "@/lib/data/tv-repository";
import type { AuthUser } from "@/types/auth";

/** Optional request metadata recorded against the session (for device lists). */
export interface SessionMeta {
  userAgent?: string | null;
  ip?: string | null;
}

export interface SessionOptions {
  /** A paired TV's sign-in: it may play, but not manage the account. */
  scope?: "tv";
  /** Lifetime in seconds; the normal sign-in lifetime when omitted. */
  maxAgeSeconds?: number;
}

/**
 * Sign a token for the user, persist a revocable session, and set the cookie.
 * Throws when the session row cannot be written: a token without its row could
 * never be revoked, so the sign-in fails instead.
 */
export async function createSession(
  user: AuthUser,
  meta: SessionMeta = {},
  options: SessionOptions = {},
): Promise<string> {
  const sid = randomUUID();
  const lifetime = options.maxAgeSeconds ?? authConfig.maxAgeSeconds;
  const expiresAt = new Date(Date.now() + lifetime * 1000).toISOString();

  await getSessionRepository().create({
    id: sid,
    userId: user.id,
    userAgent: meta.userAgent ?? null,
    ip: meta.ip ?? null,
    expiresAt,
  });

  const token = await signToken(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      sid,
      scope: options.scope,
    },
    lifetime,
  );

  const store = await cookies();
  store.set(authConfig.cookieName, token, cookieOptions(lifetime));
  return token;
}

/** Remove the session cookie AND revoke its server-side row (logout). */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(authConfig.cookieName)?.value;

  if (token) {
    const payload = await verifyToken(token);
    if (payload?.sid) {
      try {
        await getSessionRepository().delete(payload.sid);
      } catch (err) {
        console.error("[auth] failed to delete session row on logout:", err);
      }
    }
  }

  store.set(authConfig.cookieName, "", cookieOptions(0));
}

/**
 * Revoke every session for a user ("sign out everywhere", password reset), end
 * their TV pairings, and clear this cookie. Pairings are ended before and
 * again after the sessions are deleted: a phone approval or a TV claim that
 * lands in between is caught by the second pass. Every step is attempted;
 * the first failure is thrown afterwards, so a partial sign-out is never
 * reported as done.
 */
export async function destroyAllSessions(userId: string): Promise<void> {
  const steps: [string, () => Promise<void>][] = [
    ["end TV pairings", () => endTvPairingsForUser(userId)],
    ["delete all session rows", () => getSessionRepository().deleteAllForUser(userId)],
    ["end TV pairings", () => endTvPairingsForUser(userId)],
  ];
  let failure: unknown = null;
  for (const [label, step] of steps) {
    try {
      await step();
    } catch (err) {
      console.error(`[auth] sign out everywhere: failed to ${label}:`, err);
      failure ??= err;
    }
  }

  const store = await cookies();
  store.set(authConfig.cookieName, "", cookieOptions(0));
  if (failure) throw failure;
}

/**
 * Read + verify the session token from the cookie. Returns the decoded JWT
 * payload, or `null` if there's no cookie or the token is invalid/expired.
 * This does NOT hit the database — see the DAL for the authoritative check.
 */
export async function getSessionPayload() {
  const store = await cookies();
  const token = store.get(authConfig.cookieName)?.value;
  if (!token) return null;
  return verifyToken(token);
}
