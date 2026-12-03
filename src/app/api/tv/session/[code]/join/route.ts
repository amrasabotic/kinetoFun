// POST /api/tv/session/[code]/join  { confirmCode } → { ok: true, status: "authenticated" }
//
// The phone half of pairing. This is the ONLY endpoint that attaches a user to
// a TV, and it runs entirely on the existing auth system: the caller must
// already hold a full sign-in (they just logged in or were already signed in).
// A TV's own sign-in cannot pair further TVs, and admin accounts never pair.
// The phone must also type the letters the TV shows: they are not in the QR
// link, so a link sent to someone away from the TV cannot connect it.

import { NextRequest, NextResponse } from "next/server";
import { getAccountUser } from "@/lib/auth/dal";
import { getSessionPayload } from "@/lib/auth/session";
import { rateLimit, clientIp } from "@/lib/auth/rate-limit";
import { tooManyRequests } from "@/lib/auth/http";
import { endWaitingSession, markAuthenticated } from "@/lib/data/tv-repository";
import { confirmCodeMatches } from "@/lib/tv/confirm-code";
import { PAIRING_TTL_MS } from "@/lib/tv/pairing";
import { EXPIRED_MESSAGE, isTerminal, loadSessionByCode } from "@/lib/tv/request";

export const dynamic = "force-dynamic";

const JOIN_WINDOW_MS = 5 * 60 * 1000;

/** Wrong tries a code survives; the next one ends it. */
const WRONG_LETTERS_ALLOWED = 4;

function expired(code: "expired" | "too_many_tries" = "expired"): NextResponse {
  return NextResponse.json({ error: EXPIRED_MESSAGE, code }, { status: 410 });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await getAccountUser();
  // getAccountUser has just checked this session's row, so its id is present.
  const approvingSessionId = (await getSessionPayload())?.sid;
  if (!user || !approvingSessionId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // A TV holding an admin's sign-in would put the console one step away from
  // anyone in the room.
  if (user.role !== "user") {
    return NextResponse.json(
      {
        error: "Admin accounts can't be used on a TV. Sign in with a player account.",
        code: "admin_account",
      },
      { status: 403 },
    );
  }

  // Blunts code guessing: a valid account still can't sweep the 6-char space.
  const addressGate = rateLimit(`tv-join:ip:${clientIp(request)}`, 30, JOIN_WINDOW_MS);
  if (!addressGate.ok) return tooManyRequests(addressGate.retryAfterSec);
  const userGate = rateLimit(`tv-join:user:${user.id}`, 10, JOIN_WINDOW_MS);
  if (!userGate.ok) return tooManyRequests(userGate.retryAfterSec);

  const body = (await request.json().catch(() => null)) as { confirmCode?: unknown } | null;
  const typed = body?.confirmCode;
  if (typeof typed !== "string" || typed.trim() === "") {
    return NextResponse.json(
      { error: "Type the letters shown on the TV.", code: "letters_required" },
      { status: 422 },
    );
  }

  const { code } = await params;

  try {
    const loaded = await loadSessionByCode(code);
    if ("notFound" in loaded) return loaded.notFound;

    const { row, status } = loaded;

    if (isTerminal(status)) return expired();

    // Already paired. Same user (a refresh, a double tap, a re-scan) is a no-op
    // success; a different user is refused — taking over a live TV has to be an
    // explicit act on the TV itself, not something a stranger can do by
    // scanning a code they can see.
    if (status === "authenticated" || status === "ready") {
      if (row.user_id === user.id) {
        return NextResponse.json({ ok: true, status });
      }
      return NextResponse.json(
        {
          error: "This TV is already connected to another account.",
          code: "already_paired",
        },
        { status: 409 },
      );
    }

    if (!confirmCodeMatches(typed, row.secret_hash)) {
      // Counted per code, across every account and address, so guessing the
      // letters gets five tries in all before the TV shows a new code.
      const tries = rateLimit(`tv-confirm:${row.id}`, WRONG_LETTERS_ALLOWED, PAIRING_TTL_MS);
      if (tries.ok) {
        return NextResponse.json(
          { error: "Those letters don't match the TV. Check the TV and try again.", code: "wrong_code" },
          { status: 422 },
        );
      }
      await endWaitingSession(row.id);
      return expired("too_many_tries");
    }

    // The guarded UPDATE is the concurrency check: if two phones race the same
    // code, exactly one gets a row back.
    const updated = await markAuthenticated(row.id, user.id, approvingSessionId);
    if (!updated) return expired();

    return NextResponse.json({ ok: true, status: "authenticated" as const });
  } catch (err) {
    console.error("[api] POST /api/tv/session/[code]/join:", err);
    return NextResponse.json(
      { error: "Failed to connect to the TV." },
      { status: 500 },
    );
  }
}
