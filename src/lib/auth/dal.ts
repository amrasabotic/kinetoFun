// Data Access Layer — the *secure* auth check.
//
// Unlike the proxy (which does a fast, optimistic cookie check), the DAL verifies
// the session AND loads the user from the database. This is the function server
// code should call when it needs the real, current user. Results are memoized
// per request with React `cache`, so calling it in several places in one render
// hits the DB once.
//
// A sign-in has a scope. A full sign-in (`account`) may do anything its role
// allows. A paired TV's sign-in (`tv`) may play: it counts for `getCurrentUser`
// but never for `getAccountUser` or the page guards, so a TV cannot change or
// delete the account, sign it out elsewhere, pair other TVs or open the console.

import { cache } from "react";
import { redirect } from "next/navigation";
import { getSessionPayload } from "./session";
import { getSessionRepository } from "./session-repository";
import { getUserRepository } from "./repository";
import { toAuthUser } from "./serialize";
import { SESSION_RESET_PATH, isStaleSession } from "./session-reset";
import type { AuthUser, SessionScope } from "@/types/auth";

export interface CurrentSession {
  user: AuthUser;
  scope: SessionScope;
}

/** Verify the session and load its user and scope, or `null` if not signed in. */
export const getCurrentSession = cache(async (): Promise<CurrentSession | null> => {
  const session = await getSessionPayload();
  // A token without a session row could never be revoked, so it is refused.
  if (!session?.sub || !session.sid) return null;

  const record = await getSessionRepository().findValid(session.sid);
  if (!record || record.userId !== session.sub) return null;

  const user = await getUserRepository().findById(session.sub);
  if (!user || user.active === false) return null;
  return { user: toAuthUser(user), scope: session.scope === "tv" ? "tv" : "account" };
});

/** The signed-in user of any sign-in, a TV's included, or `null`. For playing. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  return (await getCurrentSession())?.user ?? null;
});

/** The signed-in user of a full sign-in only, or `null`. For managing the account. */
export const getAccountUser = cache(async (): Promise<AuthUser | null> => {
  const session = await getCurrentSession();
  return session?.scope === "account" ? session.user : null;
});

/**
 * Redirect a visitor who failed a page check to `fallback`, unless their cookie
 * is stale: that one goes through the reset route, which clears it. Otherwise
 * a revoked or demoted superadmin cookie loops between `/` (which the proxy
 * sends to the console) and the console (which sends it back to `/`). The
 * stale rule reads the session in any scope, so a TV's valid sign-in is kept.
 */
async function deny(fallback: string): Promise<never> {
  const stale = isStaleSession(await getSessionPayload(), await getCurrentUser());
  redirect(stale ? SESSION_RESET_PATH : fallback);
}

/**
 * Require an authenticated user. For Server Components / Server Actions:
 * redirects to `/login` when there is no valid session. (Route Handlers should
 * return a 401 instead — use `getCurrentUser` there.)
 */
export const requireUser = cache(async (): Promise<AuthUser> => {
  const user = await getAccountUser();
  if (!user) return deny("/login");
  return user;
});

/**
 * Require an admin or superadmin user. For Server Components:
 * redirects to `/` when the user lacks admin privileges.
 */
export const requireAdmin = cache(async (): Promise<AuthUser> => {
  const user = await getAccountUser();
  if (!user || !["admin", "superadmin"].includes(user.role)) return deny("/");
  return user;
});

/**
 * Require a superadmin user. For Server Components:
 * redirects to `/` when the user is not superadmin.
 */
export const requireSuperAdmin = cache(async (): Promise<AuthUser> => {
  const user = await getAccountUser();
  if (!user || user.role !== "superadmin") return deny("/");
  return user;
});
