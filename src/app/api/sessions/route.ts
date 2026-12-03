// POST /api/sessions  { gameId: string }  → { sessionId }
// Starts a new active play session. Requires an active session cookie.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { gameIdSchema } from "@/lib/data/game-schema";
import { isPlayableGame } from "@/lib/data/games-repository";
import { createSession } from "@/lib/data/sessions-repository";
import { playerWriteLimited } from "@/lib/http/player-write-limit";
import { getWorldAccess } from "@/lib/rewards/shop-service";
import { z } from "zod";

export const dynamic = "force-dynamic";

const startSchema = z.object({
  gameId: gameIdSchema,
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = playerWriteLimited("game-session", user.id);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = startSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 422 },
    );
  }

  try {
    if (!(await isPlayableGame(parsed.data.gameId))) {
      return NextResponse.json({ error: "This game isn't available." }, { status: 404 });
    }

    // Secret worlds must be unlocked first. Admins skip the check so they can
    // test locked games without spending tickets.
    if (user.role !== "admin" && user.role !== "superadmin") {
      const access = await getWorldAccess(user.id, parsed.data.gameId);
      if (!access.open) {
        return NextResponse.json(
          { error: "This secret world is locked.", locked: true, unlockCost: access.unlockCost },
          { status: 403 },
        );
      }
    }

    const sessionId = await createSession(user.id, parsed.data.gameId);
    return NextResponse.json({ sessionId }, { status: 201 });
  } catch (err) {
    console.error("[api] POST /api/sessions:", err);
    return NextResponse.json({ error: "Failed to start session." }, { status: 500 });
  }
}
