"use client";

// Owns the TV's side of pairing: create-or-restore a session, poll its status,
// roll the code over when it expires, and survive a flaky network.
//
// Polling (not WebSockets) on purpose — the project has no realtime layer, and
// a TV waiting on a QR code has no latency budget worth the complexity.

import { useCallback, useEffect, useState } from "react";
import { TV_POLL_INTERVAL_MS } from "@/lib/tv/limits";
import type { TvSessionView } from "@/lib/tv/pairing";
import { generateWebDeviceKey, resolveDeviceKey } from "./device-key";
import { backoffDelayMs, parseRetryAfterSec, retryDelayMs } from "./retry-delay";
import {
  clearStoredTvSession,
  readStoredTvSession,
  storeTvSession,
} from "./session-storage";
import { parseTvSessionValue, type StoredTvSession } from "./stored-session";
import { tvFetch } from "./tv-fetch";

const UNREACHABLE_MESSAGE = "Couldn't reach KinetoFun.";

/** A refused or failed request, with what the TV needs to decide how to wait. */
class TvRequestError extends Error {
  retryAfterSec: number | null;
  /** Retrying cannot help; the TV shows the error and waits for the user. */
  permanent: boolean;

  constructor(message: string, options: { retryAfterSec?: number | null; permanent?: boolean } = {}) {
    super(message);
    this.retryAfterSec = options.retryAfterSec ?? null;
    this.permanent = options.permanent ?? false;
  }
}

async function requestError(
  response: Response,
  options: { permanent?: boolean } = {},
): Promise<TvRequestError> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return new TvRequestError(body?.error ?? UNREACHABLE_MESSAGE, {
    retryAfterSec: parseRetryAfterSec(response.headers.get("retry-after")),
    permanent: options.permanent,
  });
}

/**
 * The device key for a new session. A real Pi passes its own key (KF-TV-001)
 * through the `deviceKey` option; a browser standing in for a TV gets a
 * generated one. Either way it is remembered, see `resolveDeviceKey`.
 */
function deviceKeyForSession(explicit?: string | null): string {
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {
    store = null;
  }
  return resolveDeviceKey(explicit, store, generateWebDeviceKey);
}

export interface TvSessionState {
  session: StoredTvSession | null;
  /** Letters the phone must type; only the TV gets them, and they are never stored. */
  confirmCode: string | null;
  status: TvSessionView | "starting";
  /** Display name of the paired user, once the TV is allowed to see it. */
  userName: string | null;
  /** True while the API is unreachable and we're retrying. */
  reconnecting: boolean;
  /** Set only for failures the TV can't retry its way out of. */
  error: string | null;
  /** Seconds until the current code expires (0 once it has). */
  secondsLeft: number;
  /** Discard the current session and show a fresh code. */
  regenerate: () => void;
}

export function useTvSession(options: { deviceKey?: string | null } = {}): TvSessionState {
  const { deviceKey } = options;

  const [session, setSession] = useState<StoredTvSession | null>(null);
  const [confirmCode, setConfirmCode] = useState<string | null>(null);
  const [status, setStatus] = useState<TvSessionView | "starting">("starting");
  const [userName, setUserName] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ticked once a second by the countdown effect; `secondsLeft` is derived from
  // it during render rather than stored, so nothing sets state on mount.
  const [now, setNow] = useState(() => Date.now());

  // Bumping this restarts the whole create/poll effect.
  const [generation, setGeneration] = useState(0);

  const regenerate = useCallback(() => {
    clearStoredTvSession();
    setSession(null);
    setConfirmCode(null);
    setUserName(null);
    setStatus("starting");
    setError(null);
    setGeneration((n) => n + 1);
  }, []);

  // Store an explicit key as soon as it is seen. A unit that restores a stored
  // session creates none on boot, and the next one (after a disconnect) is
  // created on a pairing screen without the key.
  useEffect(() => {
    if (deviceKey) deviceKeyForSession(deviceKey);
  }, [deviceKey]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;
    let goneInARow = 0;
    // The effect owns the live session: it is restored from storage on mount and
    // replaced whenever a code is retired. Keeping it in the closure (rather
    // than a ref synced during render) keeps the poll loop's view consistent.
    let current: StoredTvSession | null = readStoredTvSession();

    const schedule = (ms: number) => {
      if (cancelled) return;
      timer = setTimeout(() => void tick(), ms);
    };

    /** Ask the server for a brand-new pairing session. */
    async function create(): Promise<{ created: StoredTvSession; letters: string | null }> {
      const response = await fetch("/api/tv/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceKey: deviceKeyForSession(deviceKey) }),
        cache: "no-store",
      });

      if (!response.ok) {
        // 403 (device retired) and 422 (malformed device key) cannot be fixed by
        // asking again: show them and wait for the Try again button. Everything
        // else, 429 included, is retried with a growing delay.
        const refused = response.status === 403 || response.status === 422;
        throw await requestError(response, { permanent: refused });
      }

      const json = (await response.json().catch(() => null)) as { confirmCode?: unknown } | null;
      // The stored copy keeps only what a reload needs; the letters are
      // fetched again by the first poll after one.
      const created = parseTvSessionValue(json);
      if (!created) throw new TvRequestError(UNREACHABLE_MESSAGE);
      storeTvSession(created);
      return { created, letters: typeof json?.confirmCode === "string" ? json.confirmCode : null };
    }

    async function tick(): Promise<void> {
      if (cancelled) return;

      try {
        if (!current) {
          const { created, letters } = await create();
          current = created;
          if (cancelled) return;
          setSession(current);
          setConfirmCode(letters);
          setStatus("waiting");
        }

        const result = await tvFetch(
          `/api/tv/session/${encodeURIComponent(current.pairingCode)}`,
          {},
          current,
        );
        const { response } = result;

        if (cancelled) return;
        if (result.session) current = result.session;

        // Only a 404 means the session is gone. A refusal (429) or a server
        // error is a failure to wait out, never a reason to ask for a new code.
        if (!response.ok && response.status !== 404) throw await requestError(response);

        const body = (await response.json().catch(() => ({}))) as {
          status?: TvSessionView;
          user?: { name?: string };
          confirmCode?: string;
        };
        let next = response.status === 404 ? "not_found" : body.status;
        if (!next) throw new TvRequestError(UNREACHABLE_MESSAGE);

        // A session with no stored secret is owned through its cookie alone. A
        // 200 the server did not tie to that cookie means the cookie is gone
        // (lost before it reached the disk, or blocked), so the session can
        // never be claimed. It is retired like any dead code, and the growing
        // delay below keeps blocked cookies from becoming a create loop.
        if (response.ok && !current.tvSecret && !result.recognised) next = "not_found";

        // Any usable answer clears the reconnecting banner.
        failures = 0;
        setReconnecting(false);
        setError(null);

        // A code that can never be used again: drop it and start over so the TV
        // always has something scannable on screen.
        if (next === "not_found" || next === "expired" || next === "ended") {
          clearStoredTvSession();
          current = null;
          setSession(null);
          setConfirmCode(null);
          setUserName(null);
          setStatus("starting");
          // An ordinary expiry starts over at once; codes that keep dying
          // straight away are retried with a growing delay.
          goneInARow += 1;
          schedule(goneInARow === 1 ? 200 : backoffDelayMs(goneInARow));
          return;
        }
        goneInARow = 0;

        // A session restored from storage after a reload is only shown once its
        // first poll confirms it is still usable.
        setSession(current);
        setStatus(next);
        if (typeof body.confirmCode === "string") setConfirmCode(body.confirmCode);
        if (body.user?.name) setUserName(body.user.name);

        // Paired — the page navigates away; stop polling.
        if (next === "authenticated" || next === "ready") return;

        schedule(TV_POLL_INTERVAL_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof TvRequestError && err.permanent) {
          setReconnecting(false);
          setError(err.message);
          return;
        }
        failures += 1;
        setReconnecting(true);
        // A network failure carries the browser's own wording ("Failed to
        // fetch"); the TV shows its own sentence instead.
        if (failures >= 5) setError(err instanceof TvRequestError ? err.message : UNREACHABLE_MESSAGE);
        // Back off so an offline or rate-limited TV isn't asking every 2s, and
        // wait at least as long as the server asks.
        schedule(retryDelayMs(failures, err instanceof TvRequestError ? err.retryAfterSec : null));
      }
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [deviceKey, generation]);

  // Drives the "code expires in…" line. Only the interval sets state; the
  // displayed value is derived below. The server is the authority on expiry —
  // this is purely what the TV shows.
  useEffect(() => {
    if (!session) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session]);

  const secondsLeft = session
    ? Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - now) / 1000))
    : 0;

  return { session, confirmCode, status, userName, reconnecting, error, secondsLeft, regenerate };
}
