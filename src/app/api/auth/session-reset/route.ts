// GET /api/auth/session-reset?next=<login or sign-up path>
//
// The proxy sends a signed cookie that visits the login or sign-up page here.
// A cookie the server no longer honours (see isStaleSession) is cleared and the
// visitor continues to the page they asked for. A working session goes on to
// its home page untouched, so a link from another site cannot sign it out.

import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { destroySession, getSessionPayload } from "@/lib/auth/session";
import {
  SUPERADMIN_HOME,
  isStaleSession,
  sessionResetTarget,
} from "@/lib/auth/session-reset";

export const dynamic = "force-dynamic";

/** A relative Location, so the answer never depends on the Host header. */
function seeOther(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const target = sessionResetTarget(request.nextUrl.searchParams.get("next"));

  const payload = await getSessionPayload();
  if (!payload) return seeOther(target);

  const user = await getCurrentUser();
  if (user && !isStaleSession(payload, user)) {
    return seeOther(user.role === "superadmin" ? SUPERADMIN_HOME : "/");
  }

  await destroySession();
  return seeOther(target);
}
