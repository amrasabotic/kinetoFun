// GET /api/leaderboard?gameId=<slug>&limit=10
// Omit gameId for the global board.

import { type NextRequest, NextResponse } from "next/server";
import {
  listLeaderboardForGame,
  listGlobalLeaderboard,
} from "@/lib/data/scores-repository";
import { intParam } from "@/lib/http/int-param";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("gameId") ?? null;
  const limit = intParam(searchParams.get("limit"), { fallback: 10, min: 1, max: 50 });

  try {
    const entries = gameId
      ? await listLeaderboardForGame(gameId, limit)
      : await listGlobalLeaderboard(limit);
    return NextResponse.json({ entries });
  } catch (err) {
    console.error("[api] GET /api/leaderboard:", err);
    return NextResponse.json({ error: "Failed to load leaderboard." }, { status: 500 });
  }
}
