// DELETE /api/tv/pairings/[id]  → { ok: true }
//
// Disconnect one of the caller's TVs from Settings: the pairing ends and the
// TV's sign-in is revoked; the TV returns to its pairing screen. Only a full
// sign-in may do it, and only for its own pairings.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getAccountUser } from "@/lib/auth/dal";
import { endPairingForUser } from "@/lib/data/tv-repository";
import { pairingsGate } from "@/lib/tv/pairings";
import type { AuthError } from "@/types/auth";

export const dynamic = "force-dynamic";

const NOT_FOUND = "This TV is no longer connected.";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getAccountUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." } satisfies AuthError, { status: 401 });
  }

  const gate = pairingsGate(user.id);
  if (gate) return gate;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  }

  try {
    const ended = await endPairingForUser(id, user.id);
    if (!ended) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api] DELETE /api/tv/pairings/[id]:", err);
    return NextResponse.json({ error: "Failed to disconnect the TV." }, { status: 500 });
  }
}
