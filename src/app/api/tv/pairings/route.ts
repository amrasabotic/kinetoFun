// GET /api/tv/pairings  → { pairings: [{ id, connectedAt, lastSignInAt, unit }] }
//
// The TVs connected to the caller's account, for the list in Settings. Only a
// full sign-in may read it: a TV's own sign-in gets 401.

import { NextResponse } from "next/server";
import { getAccountUser } from "@/lib/auth/dal";
import { listActivePairingsForUser } from "@/lib/data/tv-repository";
import { PAIRING_MAX_AGE_MS } from "@/lib/tv/pairing";
import { pairingsGate, toPairedTv } from "@/lib/tv/pairings";
import type { AuthError } from "@/types/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAccountUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." } satisfies AuthError, { status: 401 });
  }

  const gate = pairingsGate(user.id);
  if (gate) return gate;

  try {
    const cutoff = new Date(Date.now() - PAIRING_MAX_AGE_MS).toISOString();
    const rows = await listActivePairingsForUser(user.id, cutoff);
    return NextResponse.json({ pairings: rows.map(toPairedTv) });
  } catch (err) {
    console.error("[api] GET /api/tv/pairings:", err);
    return NextResponse.json({ error: "Failed to load your TVs." }, { status: 500 });
  }
}
