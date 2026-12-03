// Server-only tv_devices / tv_sessions data access (Postgres via pg).

import { execute, query, queryOne } from "@/lib/db/server";
import {
  generatePairingCode,
  isExpired,
  pairingExpiry,
  type TvSessionStatus,
} from "@/lib/tv/pairing";

/** A row of public.tv_sessions, snake_case as stored. */
export interface TvSessionRow {
  id: string;
  device_id: string | null;
  pairing_code: string;
  secret_hash: string;
  status: TvSessionStatus;
  user_id: string | null;
  auth_session_id: string | null;
  created_at: string;
  expires_at: string;
  authenticated_at: string | null;
  last_seen_at: string | null;
}

/** Whether a TV device may still pair. Mirrors the tv_devices check constraint. */
export type TvDeviceStatus = "active" | "retired";

/** A session row with the status of the device it belongs to (null when unlinked). */
export interface TvSessionWithDevice extends TvSessionRow {
  device_status: TvDeviceStatus | null;
}

const SESSION_COLUMN_LIST = [
  "id",
  "device_id",
  "pairing_code",
  "secret_hash",
  "status",
  "user_id",
  "auth_session_id",
  "created_at",
  "expires_at",
  "authenticated_at",
  "last_seen_at",
];

const SESSION_COLUMNS = SESSION_COLUMN_LIST.join(", ");
const SESSION_COLUMNS_QUALIFIED = SESSION_COLUMN_LIST.map((c) => `s.${c}`).join(", ");

/**
 * Look up a TV device by its stable key, creating it on first sight. A real Pi
 * passes something like 'KF-TV-001'; a browser simulating a TV gets whatever
 * key the caller generated for it. Anyone may send a key, so a request never
 * changes anything about an existing device beyond when it was last seen.
 */
export async function findOrCreateDevice(
  deviceKey: string,
): Promise<{ id: string; status: TvDeviceStatus }> {
  // ON CONFLICT DO UPDATE (rather than DO NOTHING) so the RETURNING clause
  // always yields a row, even when the device already existed.
  const row = await queryOne<{ id: string; status: TvDeviceStatus }>(
    `INSERT INTO public.tv_devices (device_key, last_seen_at)
     VALUES ($1, now())
     ON CONFLICT (device_key) DO UPDATE
       SET last_seen_at = now()
     RETURNING id, status`,
    [deviceKey],
  );
  if (!row) throw new Error("[db] findOrCreateDevice: no row returned");
  return row;
}

/**
 * Create a `waiting` pairing session with a fresh unique code. Retries on the
 * (very unlikely) unique-index collision rather than trusting a single draw.
 */
export async function createTvSession(input: {
  deviceId: string | null;
  secretHash: string;
}): Promise<TvSessionRow> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const pairingCode = generatePairingCode();
    try {
      const row = await queryOne<TvSessionRow>(
        `INSERT INTO public.tv_sessions
           (device_id, pairing_code, secret_hash, status, expires_at, last_seen_at)
         VALUES ($1, $2, $3, 'waiting', $4, now())
         RETURNING ${SESSION_COLUMNS}`,
        [input.deviceId, pairingCode, input.secretHash, pairingExpiry()],
      );
      if (row) return row;
    } catch (err) {
      // 23505 = unique_violation on tv_sessions_pairing_code_key.
      if ((err as { code?: string }).code !== "23505") throw err;
    }
  }
  throw new Error("[db] createTvSession: could not allocate a unique code");
}

export async function findByCode(code: string): Promise<TvSessionWithDevice | null> {
  return queryOne<TvSessionWithDevice>(
    `SELECT ${SESSION_COLUMNS_QUALIFIED}, d.status AS device_status
     FROM public.tv_sessions s
     LEFT JOIN public.tv_devices d ON d.id = s.device_id
     WHERE s.pairing_code = $1`,
    [code],
  );
}

export async function findById(id: string): Promise<TvSessionRow | null> {
  return queryOne<TvSessionRow>(
    `SELECT ${SESSION_COLUMNS} FROM public.tv_sessions WHERE id = $1`,
    [id],
  );
}

/**
 * The effective status of a row, lazily retiring a `waiting` session whose
 * window has closed. Expiry only applies to `waiting`: once a phone has paired,
 * the TV keeps its session until someone ends it.
 *
 * Returns the status the caller should act on. Never throws on the write — a
 * failed flip just means we re-evaluate on the next request.
 */
export async function expireIfStale(row: TvSessionRow): Promise<TvSessionStatus> {
  if (row.status !== "waiting" || !isExpired(row.expires_at)) return row.status;
  try {
    await execute(
      `UPDATE public.tv_sessions SET status = 'expired'
       WHERE id = $1 AND status = 'waiting'`,
      [row.id],
    );
  } catch (err) {
    console.error("[db] expireIfStale:", err);
  }
  return "expired";
}

/**
 * Attach an authenticated user. Guarded on `status = 'waiting'` so the update
 * itself is the concurrency check: two phones racing the same code means
 * exactly one gets a row back. The approving sign-in must still exist in the
 * same statement, so an approval racing "sign out everywhere" either lands
 * before it (and is ended by it) or not at all.
 */
export async function markAuthenticated(
  id: string,
  userId: string,
  approvingSessionId: string,
): Promise<TvSessionRow | null> {
  return queryOne<TvSessionRow>(
    `UPDATE public.tv_sessions
     SET status = 'authenticated', user_id = $2, authenticated_at = now()
     WHERE id = $1 AND status = 'waiting' AND expires_at > now()
       AND EXISTS (
         SELECT 1 FROM public.auth_sessions a
         WHERE a.id = $3 AND a.user_id = $2
           AND (a.expires_at IS NULL OR a.expires_at > now())
       )
     RETURNING ${SESSION_COLUMNS}`,
    [id, userId, approvingSessionId],
  );
}

/**
 * Record the auth session minted for the TV and mark the pairing complete.
 * Returns the TV sign-in this one replaced, which the caller revokes, so a
 * pairing never leaves a live sign-in it no longer points at (two claims at
 * once included: the row lock orders them). Null when the pairing is no
 * longer live.
 */
export async function markReady(
  id: string,
  authSessionId: string,
): Promise<{ replacedSessionId: string | null } | null> {
  const row = await queryOne<{ replaced_session_id: string | null }>(
    `WITH previous AS (
       SELECT id, auth_session_id FROM public.tv_sessions WHERE id = $1 FOR UPDATE
     )
     UPDATE public.tv_sessions s
     SET status = 'ready', auth_session_id = $2, last_seen_at = now()
     FROM previous
     WHERE s.id = previous.id AND s.status IN ('authenticated', 'ready')
     RETURNING previous.auth_session_id AS replaced_session_id`,
    [id, authSessionId],
  );
  return row ? { replacedSessionId: row.replaced_session_id } : null;
}

/** Tear the pairing down. Terminal — the TV must create a new session. */
export async function markEnded(id: string): Promise<void> {
  await execute(
    `UPDATE public.tv_sessions SET status = 'ended' WHERE id = $1`,
    [id],
  );
}

/**
 * End a code that is still waiting, after too many wrong letters. A phone that
 * connected a moment earlier keeps its pairing.
 */
export async function endWaitingSession(id: string): Promise<void> {
  await execute(
    `UPDATE public.tv_sessions SET status = 'ended' WHERE id = $1 AND status = 'waiting'`,
    [id],
  );
}

/**
 * Revoke exactly the auth session that was minted for a TV. Deliberately
 * targeted: the paired user stays signed in everywhere else, including on the
 * phone they paired with.
 */
export async function revokeTvAuthSession(authSessionId: string): Promise<void> {
  try {
    await execute(`DELETE FROM public.auth_sessions WHERE id = $1`, [authSessionId]);
  } catch (err) {
    console.error("[db] revokeTvAuthSession:", err);
  }
}

/** End a pairing and sign out the TV it belongs to. */
export async function endPairing(id: string, authSessionId: string | null): Promise<void> {
  await markEnded(id);
  if (authSessionId) await revokeTvAuthSession(authSessionId);
}

/**
 * End every pairing of a user and revoke the TV sign-ins they point at, for
 * "sign out everywhere" and password resets.
 */
export async function endTvPairingsForUser(userId: string): Promise<void> {
  await execute(
    `WITH ended AS (
       UPDATE public.tv_sessions SET status = 'ended'
       WHERE user_id = $1 AND status IN ('waiting', 'authenticated', 'ready')
       RETURNING auth_session_id
     )
     DELETE FROM public.auth_sessions
     WHERE id IN (SELECT auth_session_id FROM ended WHERE auth_session_id IS NOT NULL)`,
    [userId],
  );
}

/** Best-effort liveness ping from the TV's status poll. */
export async function touchLastSeen(
  id: string,
  deviceId: string | null,
): Promise<void> {
  try {
    await execute(`UPDATE public.tv_sessions SET last_seen_at = now() WHERE id = $1`, [id]);
    if (deviceId) {
      await execute(`UPDATE public.tv_devices SET last_seen_at = now() WHERE id = $1`, [
        deviceId,
      ]);
    }
  } catch (err) {
    console.error("[db] touchLastSeen:", err);
  }
}

/**
 * Retire the code this browser was showing before, so a TV that reloads
 * repeatedly doesn't leave a trail of live codes pointing at it. Only the
 * session behind the browser's own secret is touched: a device key alone is
 * public, and must not end the codes another browser shows.
 */
export async function endPreviousWaitingSession(
  deviceId: string,
  previousSecretHash: string,
  keepSessionId: string,
): Promise<void> {
  try {
    await execute(
      `UPDATE public.tv_sessions SET status = 'ended'
       WHERE device_id = $1 AND secret_hash = $2 AND id <> $3 AND status = 'waiting'`,
      [deviceId, previousSecretHash, keepSessionId],
    );
  } catch (err) {
    console.error("[db] endPreviousWaitingSession:", err);
  }
}

/** Display name of the paired user, for the TV's welcome screen. */
export async function findPairedUserName(userId: string): Promise<string | null> {
  const row = await queryOne<{ name: string }>(
    `SELECT name FROM public.users WHERE id = $1 AND active IS NOT FALSE`,
    [userId],
  );
  return row?.name ?? null;
}

/** A live pairing as the account's owner sees it in Settings. */
export interface TvPairingRow {
  id: string;
  authenticated_at: string;
  last_seen_at: string | null;
  device_key: string | null;
}

/** The user's live pairings approved after `cutoffIso`, newest first. */
export async function listActivePairingsForUser(
  userId: string,
  cutoffIso: string,
): Promise<TvPairingRow[]> {
  return query<TvPairingRow>(
    `SELECT s.id, s.authenticated_at, s.last_seen_at, d.device_key
     FROM public.tv_sessions s
     LEFT JOIN public.tv_devices d ON d.id = s.device_id
     WHERE s.user_id = $1
       AND s.status IN ('authenticated', 'ready')
       AND s.authenticated_at > $2
     ORDER BY s.authenticated_at DESC
     LIMIT 20`,
    [userId, cutoffIso],
  );
}

/**
 * End one of the user's live pairings and sign out its TV. False when the
 * pairing is not theirs or no longer live.
 */
export async function endPairingForUser(id: string, userId: string): Promise<boolean> {
  const row = await queryOne<{ auth_session_id: string | null }>(
    `UPDATE public.tv_sessions SET status = 'ended'
     WHERE id = $1 AND user_id = $2 AND status IN ('authenticated', 'ready')
     RETURNING auth_session_id`,
    [id, userId],
  );
  if (!row) return false;
  if (row.auth_session_id) await revokeTvAuthSession(row.auth_session_id);
  return true;
}
