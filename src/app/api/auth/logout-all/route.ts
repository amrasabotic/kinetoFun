// POST /api/auth/logout-all — revoke every session for the current user
// ("sign out everywhere"), end their TV pairings, and clear this device's
// cookie. Needs a full sign-in; a TV's own sign-in gets 401.

import { NextResponse } from "next/server";
import { getAccountUser } from "@/lib/auth/dal";
import { destroyAllSessions } from "@/lib/auth/session";
import type { AuthError } from "@/types/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getAccountUser();
  if (!user) {
    return NextResponse.json(
      { error: "Not authenticated." } satisfies AuthError,
      { status: 401 },
    );
  }

  try {
    await destroyAllSessions(user.id);
  } catch {
    return NextResponse.json(
      { error: "Couldn't sign out of every device. Please try again." } satisfies AuthError,
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
