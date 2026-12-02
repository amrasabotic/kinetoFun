// POST /api/tv/session/[code]/leave  → { ok: true }
//
// Ends a pairing and returns the TV to the setup state. Two callers may do it:
//
//   the TV itself   (presents its secret): "sign out of this TV"
//   the paired user (holds the kf_auth cookie for tv_sessions.user_id):
//                   "disconnect the TV I left running at home"
//
// Nobody else: a stranger who can see the code on screen cannot kick the
// current user off.
//
// Revocation is deliberately narrow. Only the auth session that was minted FOR
// THE TV is deleted, so the user stays signed in on their phone and everywhere
// else. The TV's cookie is cleared too, but only when the TV is the caller —
// otherwise we would be clearing the requesting user's own cookie. The TV's
// secret cookie goes with it: the session it belonged to no longer exists.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { destroySession } from "@/lib/auth/session";
import { markEnded, revokeTvAuthSession } from "@/lib/data/tv-repository";
import { TV_LIMITS } from "@/lib/tv/limits";
import {
  authenticateTv,
  clearTvSecretCookie,
  limited,
  limitedByAddress,
  loadSessionByCode,
} from "@/lib/tv/request";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;

  try {
    const loaded = await loadSessionByCode(code);
    if ("notFound" in loaded) {
      return limitedByAddress(request, "leave", false) ?? loaded.notFound;
    }

    const { row } = loaded;

    const fromTv = authenticateTv(request, row) !== null;
    let fromPairedUser = false;
    if (!fromTv && row.user_id) {
      const user = await getCurrentUser();
      fromPairedUser = user?.id === row.user_id;
    }

    if (!fromTv && !fromPairedUser) {
      return (
        limitedByAddress(request, "leave", false) ??
        NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      );
    }

    // Both gates are counted only for authorised callers, so a stranger who can
    // see the code cannot use up the budget of the TV, its paired user or their
    // address.
    const addressGate = limitedByAddress(request, "leave", true);
    if (addressGate) return addressGate;
    const codeGate = limited(`tv-leave:code:${row.id}`, TV_LIMITS.leaveCode);
    if (codeGate) return codeGate;

    await markEnded(row.id);

    if (row.auth_session_id) {
      await revokeTvAuthSession(row.auth_session_id);
    }

    // Clearing the cookie only makes sense when the TV is the one asking.
    if (fromTv) {
      await destroySession();
      await clearTvSecretCookie();
    }

    return NextResponse.json({ ok: true, status: "ended" as const });
  } catch (err) {
    console.error("[api] POST /api/tv/session/[code]/leave:", err);
    return NextResponse.json(
      { error: "Failed to end the TV session." },
      { status: 500 },
    );
  }
}
