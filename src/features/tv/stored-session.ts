// What the TV remembers about its pairing session between reloads, and how a
// unit paired before the secret moved into an httpOnly cookie hands over.
//
// New sessions never store the secret: the server keeps it in a cookie scripts
// cannot read. A unit paired earlier still holds the secret here. It keeps
// sending it as a header until the server has set the cookie and a later
// request has been recognised by the cookie alone, a while after the cookie
// was set; only then is the stored secret dropped. Every state in between
// still authenticates, so a power cut at any moment leaves the unit able to
// sign in.

import type { TvAuthVia } from "@/lib/tv/credential";

export interface StoredTvSession {
  sessionId: string;
  pairingCode: string;
  expiresAt: string;
  joinUrl: string;
  /** Present only on units paired before the cookie existed. */
  tvSecret?: string;
  /** When the server first accepted the stored secret and so set the cookie (epoch ms). */
  cookieIssuedAt?: number;
  /** Cookie-only requests the server did not recognise. */
  probeFailures?: number;
}

/**
 * How the next request authenticates:
 *   cookie  no stored secret; the cookie alone.
 *   header  send the stored secret; the cookie is not proven yet.
 *   probe   send no header to test the cookie, and fall back to the header if
 *           the server does not recognise it.
 */
export type TvAuthMode = "cookie" | "header" | "probe";

/** After this many unrecognised probes the unit stays on the header. */
export const MAX_PROBE_FAILURES = 2;

/**
 * A browser keeps a new cookie in memory and writes it to disk some time later
 * (about thirty seconds in Chromium). Until then a power cut loses the cookie,
 * so the stored secret must outlive that write with a wide margin.
 */
export const COOKIE_SETTLE_MS = 2 * 60 * 1000;

/**
 * Has the cookie been around long enough to be on disk? A clock that moved
 * backwards reads as not settled, which only delays the hand-over.
 */
export function cookieSettled(session: StoredTvSession, now: number): boolean {
  if (session.cookieIssuedAt === undefined) return false;
  return now - session.cookieIssuedAt >= COOKIE_SETTLE_MS;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Parse the stored text; null when it is missing or not a usable session. */
export function parseStoredTvSession(raw: string | null | undefined): StoredTvSession | null {
  if (!raw) return null;
  try {
    return parseTvSessionValue(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Validate a parsed value, such as the body of a create response. */
export function parseTvSessionValue(value: unknown): StoredTvSession | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;

  if (
    !nonEmptyString(record.sessionId) ||
    !nonEmptyString(record.pairingCode) ||
    !nonEmptyString(record.expiresAt) ||
    !nonEmptyString(record.joinUrl)
  ) {
    return null;
  }

  const session: StoredTvSession = {
    sessionId: record.sessionId,
    pairingCode: record.pairingCode,
    expiresAt: record.expiresAt,
    joinUrl: record.joinUrl,
  };
  if (nonEmptyString(record.tvSecret)) {
    session.tvSecret = record.tvSecret;
    if (
      typeof record.cookieIssuedAt === "number" &&
      Number.isFinite(record.cookieIssuedAt) &&
      record.cookieIssuedAt > 0
    ) {
      session.cookieIssuedAt = record.cookieIssuedAt;
    }
    if (
      typeof record.probeFailures === "number" &&
      Number.isInteger(record.probeFailures) &&
      record.probeFailures > 0
    ) {
      session.probeFailures = record.probeFailures;
    }
  }
  return session;
}

export function authMode(session: StoredTvSession | null, now: number): TvAuthMode {
  if (!session?.tvSecret) return "cookie";
  if (!cookieSettled(session, now)) return "header";
  return (session.probeFailures ?? 0) < MAX_PROBE_FAILURES ? "probe" : "header";
}

export interface AuthOutcome {
  session: StoredTvSession;
  /** The request was not recognised without the header; send it again with it. */
  retryWithHeader: boolean;
}

/** Fold the server's answer to a request into the stored session. */
export function applyAuthOutcome(
  session: StoredTvSession,
  mode: TvAuthMode,
  recognisedBy: TvAuthVia | null,
  now: number,
): AuthOutcome {
  if (mode === "header") {
    // Recognised by the header: the server has just set the cookie, so the
    // settling period starts. A cookie that was lost after settling is replaced
    // the same way and settles again. Recognised by the cookie: it already
    // existed and its age is unknown, so it is counted from now.
    // Rewriting while the period is running would only churn storage.
    const settledOrUnset = session.cookieIssuedAt === undefined || cookieSettled(session, now);
    if (recognisedBy === "header" && settledOrUnset) {
      return { session: { ...session, cookieIssuedAt: now }, retryWithHeader: false };
    }
    if (recognisedBy === "cookie" && session.cookieIssuedAt === undefined) {
      return { session: { ...session, cookieIssuedAt: now }, retryWithHeader: false };
    }
    return { session, retryWithHeader: false };
  }

  if (mode === "probe") {
    if (recognisedBy === "cookie") {
      if (!cookieSettled(session, now)) return { session, retryWithHeader: false };
      // Proven: the cookie alone authenticated, long after it was set. The
      // stored secret can go.
      const rest: StoredTvSession = { ...session };
      delete rest.tvSecret;
      delete rest.cookieIssuedAt;
      delete rest.probeFailures;
      return { session: rest, retryWithHeader: false };
    }
    return {
      session: { ...session, probeFailures: (session.probeFailures ?? 0) + 1 },
      retryWithHeader: true,
    };
  }

  return { session, retryWithHeader: false };
}
