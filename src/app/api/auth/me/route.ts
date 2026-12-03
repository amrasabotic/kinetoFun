// GET /api/auth/me — validate the session token and return the current user.
// This is the secure check (verifies the JWT AND loads the user from the DB),
// and powers the frontend's auto session-restore on refresh. A paired TV's
// sign-in gets its user here too, with `scope: "tv"` so screens can hide what
// it may not do.
// PATCH /api/auth/me — update user profile fields (username, bio, avatar_color).
// DELETE /api/auth/me — permanently delete the caller's own account.
// Both changes need a full sign-in; a TV's gets 401.

import { NextResponse } from "next/server";
import { getAccountUser, getCurrentSession } from "@/lib/auth/dal";
import { getUserRepository } from "@/lib/auth/repository";
import { toAuthUser } from "@/lib/auth/serialize";
import { verifyPassword } from "@/lib/auth/password";
import { destroySession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { tooManyRequests } from "@/lib/auth/http";
import type { AuthError, AuthSuccess, CurrentUserResponse } from "@/types/auth";
import { isAvatarColor } from "@/lib/avatar-colors";
import { deleteUser, LastSuperadminError } from "@/lib/data/admin-repository";

// Always evaluated at request time (reads the session cookie); never cached.
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();

  // Signed out is a normal answer here, so no 401 noise in the browser console.
  if (!session) return NextResponse.json({ user: null });

  return NextResponse.json({ user: session.user, scope: session.scope } satisfies CurrentUserResponse);
}

export async function PATCH(req: Request) {
  const user = await getAccountUser();

  if (!user) {
    return NextResponse.json(
      { error: "Not authenticated." } satisfies AuthError,
      { status: 401 },
    );
  }

  // Profile edits are clicks; this only bounds a script writing in a loop.
  const gate = rateLimit(`profile-update:user:${user.id}`, 30, 10 * 60 * 1000);
  if (!gate.ok) return tooManyRequests(gate.retryAfterSec);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON." } satisfies AuthError,
      { status: 400 },
    );
  }

  const updates: Partial<{
    name: string;
    username: string;
    bio: string;
    avatar_color: string;
    large_text: boolean;
    reduce_motion: boolean;
  }> = {};

  if (typeof body.name === "string") {
    const trimmed = body.name.trim();
    if (trimmed.length === 0) {
      return NextResponse.json(
        { error: "Display name cannot be empty." } satisfies AuthError,
        { status: 400 },
      );
    }
    if (trimmed.length > 100) {
      return NextResponse.json(
        { error: "Display name is too long (max 100 chars)." } satisfies AuthError,
        { status: 400 },
      );
    }
    updates.name = trimmed;
  }

  if (typeof body.username === "string") {
    const trimmed = body.username.trim();
    if (trimmed.length === 0) {
      return NextResponse.json(
        { error: "Username cannot be empty." } satisfies AuthError,
        { status: 400 },
      );
    }
    if (trimmed.length > 50) {
      return NextResponse.json(
        { error: "Username is too long (max 50 chars)." } satisfies AuthError,
        { status: 400 },
      );
    }
    updates.username = trimmed;
  }

  if (typeof body.bio === "string") {
    const trimmed = body.bio.trim();
    if (trimmed.length > 500) {
      return NextResponse.json(
        { error: "Bio is too long (max 500 chars)." } satisfies AuthError,
        { status: 400 },
      );
    }
    updates.bio = trimmed;
  }

  // Only palette values are stored; the value ends up in a class attribute.
  if (typeof body.avatarColor === "string" && isAvatarColor(body.avatarColor)) {
    updates.avatar_color = body.avatarColor;
  }

  if (typeof body.largeText === "boolean") {
    updates.large_text = body.largeText;
  }

  if (typeof body.reduceMotion === "boolean") {
    updates.reduce_motion = body.reduceMotion;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields to update." } satisfies AuthError,
      { status: 400 },
    );
  }

  try {
    const repo = getUserRepository();
    const updated = await repo.update(user.id, updates);
    return NextResponse.json({ user: toAuthUser(updated) } satisfies AuthSuccess);
  } catch (err) {
    console.error("Failed to update user:", err);
    return NextResponse.json(
      { error: "Failed to update user profile." } satisfies AuthError,
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getAccountUser();

  if (!user) {
    return NextResponse.json(
      { error: "Not authenticated." } satisfies AuthError,
      { status: 401 },
    );
  }

  // Per-account cap on password attempts from any address: this endpoint is
  // as sensitive as login (another "prove the password" check) even though it
  // is destructive rather than authenticating.
  const gate = rateLimit(`delete-account:user:${user.id}`, 5, 15 * 60 * 1000);
  if (!gate.ok) return tooManyRequests(gate.retryAfterSec);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON." } satisfies AuthError,
      { status: 400 },
    );
  }

  if (typeof body.password !== "string" || body.password.length === 0) {
    return NextResponse.json(
      { error: "Password is required to delete your account." } satisfies AuthError,
      { status: 400 },
    );
  }

  try {
    const repo = getUserRepository();
    const record = await repo.findById(user.id);
    if (!record || !(await verifyPassword(body.password, record.password_hash))) {
      return NextResponse.json(
        { error: "Incorrect password." } satisfies AuthError,
        { status: 401 },
      );
    }

    // A superadmin goes through the guarded delete, so the last active one
    // cannot remove itself.
    if (user.role === "superadmin") await deleteUser(user.id);
    else await repo.deleteAccount(user.id);
    await destroySession();
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof LastSuperadminError) {
      return NextResponse.json({ error: err.message } satisfies AuthError, { status: 409 });
    }
    console.error("Failed to delete account:", err);
    return NextResponse.json(
      { error: "Failed to delete account." } satisfies AuthError,
      { status: 500 },
    );
  }
}
