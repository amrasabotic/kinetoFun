// PATCH /api/sessions/[id]  → ends the session (status=ended).
// Requires auth; only the owning user can end their session, and only once.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { endSession } from "@/lib/data/sessions-repository";
import { playerWriteLimited } from "@/lib/http/player-write-limit";

export const dynamic = "force-dynamic";

const sessionIdSchema = z.string().uuid();

export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = playerWriteLimited("session-end", user.id);
  if (limited) return limited;

  const { id } = await params;
  if (!sessionIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "This play session was not found." }, { status: 404 });
  }

  try {
    await endSession(id, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api] PATCH /api/sessions/[id]:", err);
    return NextResponse.json({ error: "Failed to end session." }, { status: 500 });
  }
}
