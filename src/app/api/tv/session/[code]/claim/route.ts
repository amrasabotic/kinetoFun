// POST /api/tv/session/[code]/claim  → { user: { name } }  (+ sets kf_auth)
//
// The step that turns a paired code into a signed-in TV. The phone authorized
// the pairing; here the TV redeems its own secret for a player-only session:
// every game API (/api/sessions, /api/scores, /api/favorites …) works on the
// TV, while account changes stay with the account's own sign-ins (see the DAL).
// The sign-in ends with the pairing, at most 90 days after the phone approved.
//
// What the TV receives is a session cookie minted server-side: never the
// user's password, and never anything that travelled through the QR code.
// Authorization is the TV secret (cookie, or the legacy x-tv-secret header):
// only the client that created this pairing session can claim it, and only
// after a phone has authenticated it.

import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { authConfig, cookieOptions } from "@/lib/auth/config";
import { getUserRepository } from "@/lib/auth/repository";
import { createSession } from "@/lib/auth/session";
import { verifyToken } from "@/lib/auth/jwt";
import { toAuthUser } from "@/lib/auth/serialize";
import {
  endPairing,
  markEnded,
  markReady,
  revokeTvAuthSession,
} from "@/lib/data/tv-repository";
import { TV_LIMITS } from "@/lib/tv/limits";
import { tvSessionLifetimeSeconds } from "@/lib/tv/pairing";
import {
  acknowledgeTv,
  authenticateTv,
  isTerminal,
  limited,
  limitedByAddress,
  loadSessionByCode,
  sessionMeta,
} from "@/lib/tv/request";

export const dynamic = "force-dynamic";

const NO_LONGER_VALID = "This TV session is no longer valid.";

function noLongerValid(): NextResponse {
  return NextResponse.json({ status: "ended" as const, error: NO_LONGER_VALID }, { status: 410 });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;

  try {
    const loaded = await loadSessionByCode(code);
    if ("notFound" in loaded) {
      return limitedByAddress(request, "claim", false) ?? loaded.notFound;
    }

    const { row, status } = loaded;

    const credential = authenticateTv(request, row);
    if (!credential) {
      return (
        limitedByAddress(request, "claim", false) ??
        NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      );
    }

    // Both gates are counted only once the secret is proven, so a stranger who
    // can see the code cannot use up the budget of the TV or of its address.
    const addressGate = limitedByAddress(request, "claim", true);
    if (addressGate) return addressGate;
    const codeGate = limited(`tv-claim:code:${row.id}`, TV_LIMITS.claimCode);
    if (codeGate) return codeGate;

    // A retired unit may not sign in, even with a session that was paired earlier.
    if (row.device_status === "retired") {
      return NextResponse.json(
        { error: "Failed to finish setting up this TV." },
        { status: 403 },
      );
    }

    if (isTerminal(status)) {
      return NextResponse.json({ status, error: "This TV session has ended." }, { status: 410 });
    }

    if (status !== "authenticated" && status !== "ready") {
      return NextResponse.json(
        { status, error: "Nobody has connected to this TV yet." },
        { status: 409 },
      );
    }

    if (!row.user_id) {
      return NextResponse.json({ error: "This TV session has no user." }, { status: 409 });
    }

    const record = await getUserRepository().findById(row.user_id);
    if (!record || record.active === false) {
      // The paired account is gone or suspended — retire the pairing so the TV
      // falls back to showing a fresh QR rather than sitting on a dead session.
      await markEnded(row.id);
      return noLongerValid();
    }

    // Admin and superadmin accounts never sign in on a TV, including one that
    // was paired before they were promoted.
    if (record.role !== "user") {
      await endPairing(row.id, row.auth_session_id);
      return noLongerValid();
    }

    const user = toAuthUser(record);

    // Mints the JWT, writes the revocable auth_sessions row, and sets the
    // httpOnly cookie on this response.
    const token = await createSession(user, sessionMeta(request), {
      scope: "tv",
      maxAgeSeconds: tvSessionLifetimeSeconds(row.authenticated_at),
    });

    // Recover the session id from the token we just issued so `leave` can
    // revoke exactly this session later, without touching the phone's.
    const sid = (await verifyToken(token))?.sid;
    if (!sid) throw new Error("claim: the new TV sign-in has no session id");
    const ready = await markReady(row.id, sid);

    // The pairing ended while this claim ran (disconnected from Settings, or
    // "sign out everywhere"): the sign-in just minted must not outlive it.
    if (!ready) {
      await revokeTvAuthSession(sid);
      (await cookies()).set(authConfig.cookieName, "", cookieOptions(0));
      return noLongerValid();
    }

    // Claiming is idempotent (the TV may reload this screen), and each claim
    // mints a fresh sign-in: the one it replaced is revoked, so no TV sign-in
    // outlives the pairing that `leave` and Disconnect know about.
    if (ready.replacedSessionId && ready.replacedSessionId !== sid) {
      await revokeTvAuthSession(ready.replacedSessionId);
    }

    return acknowledgeTv(NextResponse.json({ user: { name: user.name } }), credential);
  } catch (err) {
    console.error("[api] POST /api/tv/session/[code]/claim:", err);
    return NextResponse.json(
      { error: "Failed to finish setting up this TV." },
      { status: 500 },
    );
  }
}
