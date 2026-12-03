// Frontend auth client — the browser-side boundary to the real auth API.
//
// This replaces the old in-memory mock. It only talks to `/api/auth/*` over
// fetch (the JWT lives in an httpOnly cookie, so there is no token to handle
// here) and maps the canonical `AuthUser` onto the richer UI `User` so every
// existing screen keeps working. It must NOT import `@/lib/auth/*` (server-only).

import type { User } from "@/types";
import type { AuthError, AuthSuccess, AuthUser, CurrentUserResponse } from "@/types/auth";
import { avatarColorFor } from "@/lib/avatar-colors";

/**
 * Project the auth identity onto the UI `User`, filling display/game fields
 * that don't live in the auth database yet (level, xp, avatar). When those
 * move to the DB, this mapper is the only place that changes.
 */
export function toAppUser(authUser: AuthUser): User {
  const localPart = authUser.email.split("@")[0] ?? "player";
  return {
    id: authUser.id,
    username: authUser.username ?? (localPart.toLowerCase().replace(/[^a-z0-9_]/g, "") || "player"),
    displayName: authUser.name,
    email: authUser.email,
    avatarColor: authUser.avatarColor ?? avatarColorFor(authUser.id),
    level: authUser.level ?? 1,
    xp: authUser.xp ?? 0,
    tickets: authUser.tickets ?? 0,
    equippedAvatar: authUser.equippedAvatar,
    equippedFrame: authUser.equippedFrame,
    equippedBanner: authUser.equippedBanner,
    joinedAt: authUser.createdAt,
    bio: authUser.bio,
    role: authUser.role,
    active: authUser.active ?? true,
    largeText: authUser.largeText,
    reduceMotion: authUser.reduceMotion,
  };
}

/** Thrown on a non-2xx auth response; carries the status and any field errors. */
export class AuthRequestError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AuthRequestError";
    this.status = status;
    this.fields = fields;
  }
}

async function readUser(res: Response): Promise<User> {
  const data = (await res.json().catch(() => null)) as
    | AuthSuccess
    | AuthError
    | null;

  if (!res.ok || !data || !("user" in data)) {
    const err = (data ?? {}) as AuthError;
    throw new AuthRequestError(
      err.error ?? "Something went wrong. Please try again.",
      res.status,
      err.fields,
    );
  }
  return toAppUser(data.user);
}

export const authService = {
  /** Register a new account; the server sets the session cookie on success. */
  async register(name: string, email: string, password: string): Promise<User> {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    return readUser(res);
  },

  /** Sign in with credentials; the server sets the session cookie on success. */
  async login(email: string, password: string): Promise<User> {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return readUser(res);
  },

  /** Clear the session cookie (this device). */
  async logout(): Promise<void> {
    await fetch("/api/auth/logout", { method: "POST" });
  },

  /** Revoke every session for the user ("sign out everywhere"). Throws when the server could not finish. */
  async logoutAll(): Promise<void> {
    const res = await fetch("/api/auth/logout-all", { method: "POST" });
    // 401: this sign-in was already revoked elsewhere, which is the goal.
    if (!res.ok && res.status !== 401) {
      const data = (await res.json().catch(() => null)) as AuthError | null;
      throw new AuthRequestError(data?.error ?? "Something went wrong. Please try again.", res.status);
    }
  },

  /** Permanently delete the signed-in user's own account. Throws on failure
   *  (e.g. wrong password) — the caller decides what to show. */
  async deleteAccount(password: string): Promise<void> {
    const res = await fetch("/api/auth/me", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as AuthError | null;
      throw new AuthRequestError(
        data?.error ?? "Something went wrong. Please try again.",
        res.status,
        data?.fields,
      );
    }
  },

  /**
   * Restore the session from the cookie. Returns `null` when not signed in.
   * `tvSignIn` marks a paired TV's sign-in, which may play but not manage the account.
   */
  async me(): Promise<{ user: User; tvSignIn: boolean } | null> {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as CurrentUserResponse | null;
    return data?.user ? { user: toAppUser(data.user), tvSignIn: data.scope === "tv" } : null;
  },

  /** Request a password reset email. Always resolves — the server never reveals whether the email exists. */
  async forgotPassword(email: string): Promise<void> {
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as AuthError | null;
      throw new AuthRequestError(
        data?.error ?? "Something went wrong. Please try again.",
        res.status,
        data?.fields,
      );
    }
  },

  /** Consume a reset token and set a new password. */
  async resetPassword(token: string, password: string): Promise<void> {
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as AuthError | null;
      throw new AuthRequestError(
        data?.error ?? "Something went wrong. Please try again.",
        res.status,
        data?.fields,
      );
    }
  },
};
