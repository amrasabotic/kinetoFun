// POST /api/auth/reset-password — consume a reset token, set a new password.

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { resetPasswordSchema, toFieldErrors } from "@/lib/auth/validation";
import { getUserRepository } from "@/lib/auth/repository";
import { getPasswordResetRepository } from "@/lib/auth/password-reset-repository";
import { hashPassword } from "@/lib/auth/password";
import { destroyAllSessions } from "@/lib/auth/session";
import { rateLimit, rateLimitReset, clientIp } from "@/lib/auth/rate-limit";
import { loginEmailLimitKey } from "@/lib/auth/login-limit";
import { tooManyRequests } from "@/lib/auth/http";
import type { AuthError } from "@/types/auth";

const ADMIN_PASSWORD_MIN_LENGTH = 12;

export async function POST(request: Request) {
  const ip = clientIp(request);

  // Caps brute-forcing the token itself.
  const gate = rateLimit(`reset-password:ip:${ip}`, 20, 60 * 60 * 1000);
  if (!gate.ok) return tooManyRequests(gate.retryAfterSec);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." } satisfies AuthError,
      { status: 400 },
    );
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields.",
        fields: toFieldErrors(parsed.error),
      } satisfies AuthError,
      { status: 400 },
    );
  }

  const { token, password } = parsed.data;
  const tokenHash = createHash("sha256").update(token).digest("hex");

  try {
    const resetRepo = getPasswordResetRepository();
    const record = await resetRepo.findValid(tokenHash);

    if (!record) {
      return NextResponse.json(
        { error: "This reset link is invalid or has expired. Please request a new one." } satisfies AuthError,
        { status: 400 },
      );
    }

    const users = getUserRepository();
    // Loaded before anything changes, so a failed lookup cannot turn a
    // completed reset into an error answer.
    const user = await users.findById(record.userId);

    // Checked before the token is spent, so the owner can retry the same link.
    if (
      user &&
      (user.role === "admin" || user.role === "superadmin") &&
      password.length < ADMIN_PASSWORD_MIN_LENGTH
    ) {
      return NextResponse.json(
        { error: "Admin passwords must be at least 12 characters." } satisfies AuthError,
        { status: 400 },
      );
    }

    const passwordHash = await hashPassword(password);
    await users.updatePassword(record.userId, passwordHash);
    await resetRepo.markUsed(tokenHash);
    // Any other link issued earlier must not outlive this reset.
    await resetRepo.invalidateForUser(record.userId);

    // A password reset is a strong signal the old credentials may be
    // compromised — sign out every existing session, same as "logout everywhere".
    // The password has changed by now, so a failure here is logged and the
    // reset still reports success.
    await destroyAllSessions(record.userId).catch((err) => {
      console.error("[auth] reset-password: sign out everywhere incomplete:", err);
    });

    // The owner proved access to the mailbox, so guesses at the old password
    // no longer lock them out of signing in.
    if (user) rateLimitReset(loginEmailLimitKey(user.email));

    return NextResponse.json({ message: "Your password has been reset. Please sign in." });
  } catch (err) {
    console.error("[auth] reset-password failed:", err);
    return NextResponse.json(
      { error: "Something went wrong resetting your password." } satisfies AuthError,
      { status: 500 },
    );
  }
}
