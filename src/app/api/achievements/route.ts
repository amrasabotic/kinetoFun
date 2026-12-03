// POST /api/achievements  { gameId: string, achievementIds: string[] }
// Records in-game achievements the player has unlocked. Requires auth. Answers
// `deferred: true` while no session of the game has run long enough.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { gameIdSchema } from "@/lib/data/game-schema";
import { isPlayableGame } from "@/lib/data/games-repository";
import { playerWriteLimited } from "@/lib/http/player-write-limit";
import { syncGameAchievements } from "@/lib/rewards/service";

export const dynamic = "force-dynamic";

const syncSchema = z.object({
  gameId: gameIdSchema,
  // Larger than any game's catalogue; ids outside the catalogue are ignored.
  achievementIds: z.array(z.string().min(1).max(100)).max(100),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = playerWriteLimited("achievements", user.id);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = syncSchema.safeParse(body);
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
    return NextResponse.json(await syncGameAchievements({ userId: user.id, ...parsed.data }));
  } catch (err) {
    console.error("[api] POST /api/achievements:", err);
    return NextResponse.json({ error: "Failed to save achievements." }, { status: 500 });
  }
}
