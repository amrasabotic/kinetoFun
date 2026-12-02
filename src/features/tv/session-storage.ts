// Browser storage for the TV's pairing session. Storage can be blocked (private
// mode, kiosk policy); every access degrades to "nothing stored".

import { parseStoredTvSession, type StoredTvSession } from "./stored-session";

const SESSION_KEY = "kf_tv_session";

export function readStoredTvSession(): StoredTvSession | null {
  if (typeof window === "undefined") return null;
  try {
    return parseStoredTvSession(window.localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function clearStoredTvSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode / storage disabled: the TV just re-pairs on reload */
  }
}

export function storeTvSession(session: StoredTvSession): void {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* non-fatal: pairing still works, it just won't survive a refresh */
  }
}

/**
 * Save progress on a session, but only while it is still the stored one, so a
 * slow response cannot bring back a session that was cleared or replaced.
 */
export function updateStoredTvSession(session: StoredTvSession): void {
  if (readStoredTvSession()?.sessionId === session.sessionId) storeTvSession(session);
}
