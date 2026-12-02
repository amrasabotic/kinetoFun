// The TV secret lives in an httpOnly cookie, out of reach of scripts running
// in the page (games are same-origin and can read local storage). The cookie is
// scoped to the pairing API and never sent cross-site.

import { cookieOptions } from "@/lib/auth/config";

export const TV_SECRET_COOKIE = "kf_tv_secret";

/** Browsers cap cookie lifetime at 400 days; a paired session never expires. */
export const TV_SECRET_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export function tvSecretCookieOptions(maxAgeSeconds: number = TV_SECRET_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    // Same condition as the sign-in cookie, so both work on the same origins.
    secure: cookieOptions().secure,
    sameSite: "strict" as const,
    path: "/api/tv",
    maxAge: maxAgeSeconds,
  };
}
