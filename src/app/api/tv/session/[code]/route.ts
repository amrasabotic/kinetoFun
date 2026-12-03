// GET /api/tv/session/[code]  → { status } | { status, confirmCode } | { status, user: { name } }
//
// Two callers, two answers:
//
//   The TV  presents its secret (cookie, or the legacy x-tv-secret header) and
//           polls this every two seconds while waiting, getting the letters it
//           shows for the phone to type. Once paired it also gets the display
//           name for the welcome screen.
//
//   A phone that has just scanned the QR calls it WITHOUT the secret, only to
//           learn whether the code is still usable. It gets the bare status,
//           never the paired user's name nor the letters, so knowing a code
//           (it is in the QR link, which can be photographed or sent on)
//           reveals nothing about whose account is on it and is not enough
//           to connect.

import { NextRequest, NextResponse } from "next/server";
import { findPairedUserName, touchLastSeen } from "@/lib/data/tv-repository";
import { tvConfirmCode } from "@/lib/tv/confirm-code";
import { TV_LIMITS } from "@/lib/tv/limits";
import {
  acknowledgeTv,
  authenticateTv,
  limited,
  limitedByAddress,
  loadSessionByCode,
} from "@/lib/tv/request";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;

  try {
    const loaded = await loadSessionByCode(code);
    if ("notFound" in loaded) {
      return limitedByAddress(request, "poll", false) ?? loaded.notFound;
    }

    const { row, status } = loaded;

    // Unauthenticated view: status only. Counted in the failure bucket, so
    // junk requests never use up the budget of real units on the same address.
    const credential = authenticateTv(request, row);
    if (!credential) {
      const addressGate = limitedByAddress(request, "poll", false);
      if (addressGate) return addressGate;
      return NextResponse.json({ status });
    }

    // Both gates are counted only once the secret is proven, so knowing the
    // code on screen does not let a stranger use up the TV's budget.
    const addressGate = limitedByAddress(request, "poll", true);
    if (addressGate) return addressGate;
    const codeGate = limited(`tv-poll:code:${row.id}`, TV_LIMITS.pollCode);
    if (codeGate) return codeGate;

    // The TV's view. Treat the poll as a liveness ping.
    await touchLastSeen(row.id, row.device_id);

    if ((status === "authenticated" || status === "ready") && row.user_id) {
      const name = await findPairedUserName(row.user_id);
      // A paired user who has since been deleted or deactivated leaves the TV
      // holding a session it can't use. Report it as ended so the TV recovers
      // by generating a fresh code.
      if (!name) return acknowledgeTv(NextResponse.json({ status: "ended" as const }), credential);
      return acknowledgeTv(NextResponse.json({ status, user: { name } }), credential);
    }

    if (status === "waiting") {
      return acknowledgeTv(
        NextResponse.json({ status, confirmCode: tvConfirmCode(row.secret_hash) }),
        credential,
      );
    }
    return acknowledgeTv(NextResponse.json({ status }), credential);
  } catch (err) {
    console.error("[api] GET /api/tv/session/[code]:", err);
    return NextResponse.json(
      { error: "Failed to read TV session." },
      { status: 500 },
    );
  }
}
