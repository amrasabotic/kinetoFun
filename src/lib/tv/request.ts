// Shared request-side helpers for the /api/tv route handlers.

import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/auth/rate-limit";
import { tooManyRequests } from "@/lib/auth/http";
import {
  isPairingTooOld,
  isWellFormedCode,
  normalizeCode,
  type TvSessionView,
} from "./pairing";
import { pickTvCredential, type TvCredential } from "./credential";
import { TV_AUTH_HEADER, TV_SECRET_HEADER } from "./headers";
import { TV_SECRET_COOKIE, tvSecretCookieOptions } from "./secret-cookie";
import { addressGate, type TvRoute } from "./address-gate";
import type { TvLimit } from "./limits";
import {
  endPairing,
  findByCode,
  expireIfStale,
  type TvSessionWithDevice,
} from "@/lib/data/tv-repository";

/** Message the phone shows when a scanned code is no longer usable. */
export const EXPIRED_MESSAGE =
  "This TV connection has expired. Please scan the new QR code shown on the TV.";

/** The credential that proves this request comes from the TV that owns the session. */
export function authenticateTv(
  request: NextRequest,
  row: TvSessionWithDevice,
): TvCredential | null {
  return pickTvCredential({
    cookie: request.cookies.get(TV_SECRET_COOKIE)?.value,
    header: request.headers.get(TV_SECRET_HEADER),
    secretHash: row.secret_hash,
  });
}

export async function setTvSecretCookie(secret: string): Promise<void> {
  (await cookies()).set(TV_SECRET_COOKIE, secret, tvSecretCookieOptions());
}

export async function clearTvSecretCookie(): Promise<void> {
  (await cookies()).set(TV_SECRET_COOKIE, "", tvSecretCookieOptions(0));
}

/**
 * Tell the TV how it was recognised. A unit still presenting its secret as a
 * header gets the cookie set now, which is how it moves off browser storage.
 * These answers carry the letters or the player's name, so no cache in front
 * may keep them.
 */
export async function acknowledgeTv<T extends NextResponse>(
  response: T,
  credential: TvCredential,
): Promise<T> {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set(TV_AUTH_HEADER, credential.via);
  if (credential.via === "header") await setTvSecretCookie(credential.secret);
  return response;
}

/** A ready 429 when `key` is over its limit, otherwise null. */
export function limited(key: string, limit: TvLimit): NextResponse | null {
  const gate = rateLimit(key, limit.limit, limit.windowMs);
  return gate.ok ? null : tooManyRequests(gate.retryAfterSec);
}

/**
 * Count the request against its address. Call it after the credential has been
 * checked: `authenticated` selects the bucket real units use, anything else the
 * failure bucket (see address-gate.ts).
 */
export function limitedByAddress(
  request: Request,
  route: TvRoute,
  authenticated: boolean,
): NextResponse | null {
  const { key, limit } = addressGate(route, clientIp(request), authenticated);
  return limited(key, limit);
}

interface Loaded {
  row: TvSessionWithDevice;
  /** Status after lazily retiring a timed-out session or a retired device's. */
  status: Exclude<TvSessionView, "not_found">;
}

/**
 * Resolve a `[code]` route param to a session plus its effective status, or a
 * ready-to-return 404. Codes are matched case-insensitively so a QR read as
 * lowercase still works. A session of a retired device always reads as ended,
 * and so does a pairing past its 90 days; a live pairing of either kind is
 * ended here together with its TV's sign-in.
 */
export async function loadSessionByCode(
  rawCode: string,
): Promise<Loaded | { notFound: NextResponse }> {
  const code = normalizeCode(rawCode);

  // Reject malformed codes before touching the database — cheap, and it keeps
  // scanner noise out of the query log.
  if (!isWellFormedCode(code)) {
    return { notFound: notFoundResponse() };
  }

  const row = await findByCode(code);
  if (!row) return { notFound: notFoundResponse() };

  const live = row.status === "authenticated" || row.status === "ready";
  const retired = row.device_status === "retired";
  if (live && (retired || isPairingTooOld(row.authenticated_at))) {
    await endPairing(row.id, row.auth_session_id);
    return { row, status: "ended" };
  }
  if (retired) return { row, status: "ended" };

  return { row, status: await expireIfStale(row) };
}

export function notFoundResponse(): NextResponse {
  return NextResponse.json({ status: "not_found" as const }, { status: 404 });
}

/** A pairing session in one of these states can never be joined again. */
export function isTerminal(status: string): boolean {
  return status === "expired" || status === "ended";
}

/** Request metadata recorded against a minted auth session. */
export function sessionMeta(request: Request) {
  return {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request),
  };
}
