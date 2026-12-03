// POST /api/tv/session  { deviceKey? }
//   → { sessionId, pairingCode, expiresAt, joinUrl, confirmCode }  (+ sets kf_tv_secret)
//
// Called by the TV itself (Chromium on a Raspberry Pi, or a desktop browser
// simulating one). Deliberately unauthenticated: the whole point of pairing is
// that the TV has no user yet. The TV's secret is delivered once, in an
// httpOnly cookie that scripts in the page cannot read, and is the TV's only
// credential for the rest of the flow. The pairing code is public by design
// (it is in the QR link); the confirm letters go only to the TV, which shows
// them on screen for the phone to type.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, clientIp } from "@/lib/auth/rate-limit";
import { tooManyRequests } from "@/lib/auth/http";
import { siteOrigin } from "@/lib/http/site-origin";
import { DEVICE_KEY_PATTERN } from "@/lib/tv/device-key-format";
import { setTvSecretCookie } from "@/lib/tv/request";
import { TV_SECRET_COOKIE } from "@/lib/tv/secret-cookie";
import { tvConfirmCode } from "@/lib/tv/confirm-code";
import {
  generateAnonymousDeviceKey,
  generateTvSecret,
  hashTvSecret,
} from "@/lib/tv/pairing";
import {
  createTvSession,
  endPreviousWaitingSession,
  findOrCreateDevice,
} from "@/lib/data/tv-repository";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  // A real device sends its stable key (e.g. 'KF-TV-001'). A browser simulating
  // a TV may omit it, in which case we mint an anonymous one.
  deviceKey: z.string().regex(DEVICE_KEY_PATTERN, "Invalid input").optional(),
});

export async function POST(request: NextRequest) {
  const ip = clientIp(request);

  // A TV creates a session on boot, on refresh, and every 5 minutes as codes
  // expire — generous, but bounded, so this can't be used to flood the table.
  const gate = rateLimit(`tv-create:ip:${ip}`, 20, 5 * 60 * 1000);
  if (!gate.ok) return tooManyRequests(gate.retryAfterSec);

  // The body is optional: a bare POST is a valid "give me a session" request.
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 422 },
    );
  }

  try {
    const deviceKey = parsed.data.deviceKey ?? generateAnonymousDeviceKey();
    const device = await findOrCreateDevice(deviceKey);

    // A retired unit must not start new pairings.
    if (device.status === "retired") {
      return NextResponse.json({ error: "Failed to create a TV session." }, { status: 403 });
    }

    const tvSecret = generateTvSecret();
    const secretHash = hashTvSecret(tvSecret);
    const session = await createTvSession({ deviceId: device.id, secretHash });

    // A TV that reloaded left its previous code on screen for nobody; retire it
    // so only the code currently displayed is scannable. The browser's own
    // previous secret names that code.
    const previousSecret = request.cookies.get(TV_SECRET_COOKIE)?.value;
    if (previousSecret) {
      await endPreviousWaitingSession(device.id, hashTvSecret(previousSecret), session.id);
    }

    // Replaces the cookie of any earlier session on this browser.
    await setTvSecretCookie(tvSecret);

    return NextResponse.json(
      {
        sessionId: session.id,
        pairingCode: session.pairing_code,
        expiresAt: session.expires_at,
        joinUrl: `${siteOrigin(request)}/tv/join/${session.pairing_code}`,
        confirmCode: tvConfirmCode(secretHash),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api] POST /api/tv/session:", err);
    return NextResponse.json(
      { error: "Failed to create a TV session." },
      { status: 500 },
    );
  }
}
