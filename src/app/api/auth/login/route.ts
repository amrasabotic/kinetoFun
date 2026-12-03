// POST /api/auth/login — verify credentials, start a session.

import { NextResponse } from "next/server";
import { loginSchema, toFieldErrors } from "@/lib/auth/validation";
import { getUserRepository } from "@/lib/auth/repository";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { toAuthUser } from "@/lib/auth/serialize";
import { rateLimit, rateLimitReset, clientIp } from "@/lib/auth/rate-limit";
import { loginEmailLimitKey } from "@/lib/auth/login-limit";
import { tooManyRequests } from "@/lib/auth/http";
import type { AuthError, AuthSuccess } from "@/types/auth";

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export async function POST(request: Request) {
  const ip = clientIp(request);

  // Broad per-IP cap first (cheap) — blunts credential-spraying across emails.
  const ipGate = rateLimit(`login:ip:${ip}`, 20, WINDOW_MS);
  if (!ipGate.ok) return tooManyRequests(ipGate.retryAfterSec);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." } satisfies AuthError,
      { status: 400 },
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields.",
        fields: toFieldErrors(parsed.error),
      } satisfies AuthError,
      { status: 400 },
    );
  }

  const { email, password } = parsed.data;

  // Tighter per-(IP, email) cap: the brute-force protection from one address.
  const idKey = `login:id:${ip}:${email.toLowerCase()}`;
  const idGate = rateLimit(idKey, 5, WINDOW_MS);
  if (!idGate.ok) return tooManyRequests(idGate.retryAfterSec);

  // Per-email cap across all addresses, so guessing from many addresses stops
  // too. Checked after the per-address cap, so one address alone cannot use up
  // the account owner's budget. Someone guessing from many addresses can keep
  // an email locked while they continue; that is the accepted cost.
  const emailKey = loginEmailLimitKey(email);
  const emailGate = rateLimit(emailKey, 10, WINDOW_MS);
  if (!emailGate.ok) return tooManyRequests(emailGate.retryAfterSec);

  try {
    const record = await getUserRepository().findByEmail(email);

    // Constant-ish work whether or not the user exists, to avoid leaking which
    // emails are registered via response timing.
    const valid = record
      ? await verifyPassword(password, record.password_hash)
      : (await hashPassword(password), false);

    if (!record || !valid) {
      return NextResponse.json(
        { error: "Invalid email or password." } satisfies AuthError,
        { status: 401 },
      );
    }

    if (record.active === false) {
      return NextResponse.json(
        { error: "This account has been suspended." } satisfies AuthError,
        { status: 401 },
      );
    }

    // Don't penalise a user who eventually succeeds.
    rateLimitReset(idKey);
    rateLimitReset(emailKey);
    const user = toAuthUser(record);
    await createSession(user, {
      ip,
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({ user } satisfies AuthSuccess);
  } catch (err) {
    console.error("[auth] login failed:", err);
    return NextResponse.json(
      { error: "Something went wrong signing you in." } satisfies AuthError,
      { status: 500 },
    );
  }
}
