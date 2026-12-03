// POST /api/scores  { gameId: string, score: number, sessionId: string }
// Requires an active session (httpOnly cookie) and the play session the score
// belongs to. A finished session of at least the minimum length also earns
// XP, tickets, streak progress and badges, once.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { submitScore } from "@/lib/data/scores-repository";
import { gameIdSchema } from "@/lib/data/game-schema";
import { isPlayableGame } from "@/lib/data/games-repository";
import { isOwnedSession } from "@/lib/data/sessions-repository";
import { playerWriteLimited } from "@/lib/http/player-write-limit";
import { awardForCompletedGame } from "@/lib/rewards/service";
import { MAX_SCORE, type GameRewardResult } from "@/lib/rewards/catalog";
import { z } from "zod";

export const dynamic = "force-dynamic";

const SESSION_NOT_FOUND = "This play session was not found.";

const scoreSchema = z.object({
  gameId: gameIdSchema,
  score: z
    .number()
    .int("score must be a non-negative integer")
    .min(0, "score must be a non-negative integer")
    .max(MAX_SCORE, "Score is out of range."),
  sessionId: z.string({ error: SESSION_NOT_FOUND }).uuid(SESSION_NOT_FOUND),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = playerWriteLimited("score", user.id);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = scoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 422 },
    );
  }

  try {
    const { gameId, score: points, sessionId } = parsed.data;
    if (!(await isPlayableGame(gameId))) {
      return NextResponse.json({ error: "This game isn't available." }, { status: 404 });
    }
    if (!(await isOwnedSession(sessionId, user.id, gameId))) {
      return NextResponse.json({ error: SESSION_NOT_FOUND }, { status: 404 });
    }

    const score = await submitScore(user.id, gameId, points);

    // Rewards are best-effort: a failure here must not lose the score the
    // player just earned.
    let xpEarned = 0;
    let rewards: GameRewardResult | null = null;
    try {
      const outcome = await awardForCompletedGame({
        userId: user.id,
        gameId,
        sessionId,
        scoreId: score.id,
        score: points,
      });
      if (outcome.eligible) {
        xpEarned = outcome.xpEarned;
        rewards = outcome.result;
      }
    } catch (rewardErr) {
      console.error("[api] Failed to award rewards:", rewardErr);
    }

    return NextResponse.json({ score, xpEarned, rewards }, { status: 201 });
  } catch (err) {
    console.error("[api] POST /api/scores:", err);
    return NextResponse.json({ error: "Failed to submit score." }, { status: 500 });
  }
}
