// Rules for a sign-in cookie that still carries a valid signature but that the
// server no longer honours. The proxy checks only the signature, so without
// these rules such a cookie keeps bouncing the visitor away from the login
// page until it expires.

import { safeNextPath } from "@/lib/http/safe-next";
import type { AuthUser, JwtPayload } from "@/types/auth";

/** Clears a stale cookie, then continues to the login or sign-up page. */
export const SESSION_RESET_PATH = "/api/auth/session-reset";

/** Where a signed-in superadmin is sent instead of the player home. */
export const SUPERADMIN_HOME = "/superadmin/dashboard";

/**
 * Stale: a cookie is present, but its session was revoked, its account is gone
 * or suspended, or its superadmin claim no longer matches the account. The
 * proxy routes on that claim alone, so a mismatch would loop between `/` and
 * the console (a demoted superadmin) or keep the console out of reach (a
 * promoted one). An outdated user or admin claim is trusted nowhere, so that
 * session is kept. Callers pass the user from `getCurrentUser()`, which
 * honours any valid session.
 */
export function isStaleSession(
  payload: Pick<JwtPayload, "role"> | null,
  user: Pick<AuthUser, "role"> | null,
): boolean {
  if (!payload) return false;
  if (!user) return true;
  return (payload.role === "superadmin") !== (user.role === "superadmin");
}

/** Where the reset route continues: the login or sign-up page asked for, else the login page. */
export function sessionResetTarget(next: string | null): string {
  const url = new URL(safeNextPath(next), "https://app.invalid");
  if (url.pathname !== "/login" && url.pathname !== "/signup") return "/login";
  return `${url.pathname}${url.search}${url.hash}`;
}
