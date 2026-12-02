// Fetch for the TV's own pairing requests. Authentication is the httpOnly
// cookie; a unit paired before the cookie existed also presents its stored
// secret until the hand-over in `stored-session.ts` has completed.

import type { TvAuthVia } from "@/lib/tv/credential";
import { TV_AUTH_HEADER, TV_SECRET_HEADER } from "@/lib/tv/headers";
import { updateStoredTvSession } from "./session-storage";
import { applyAuthOutcome, authMode, type StoredTvSession, type TvAuthMode } from "./stored-session";

function recognisedBy(response: Response): TvAuthVia | null {
  const value = response.headers.get(TV_AUTH_HEADER);
  return value === "cookie" || value === "header" ? value : null;
}

function send(input: string, init: RequestInit, secret: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (secret) headers.set(TV_SECRET_HEADER, secret);
  return fetch(input, { ...init, headers, cache: "no-store" });
}

/**
 * Only a success or a 401 says whether the server recognised the credential.
 * Other refusals (rate limit, session ended, server error) say nothing about it.
 */
function tellsRecognition(response: Response): boolean {
  return response.ok || response.status === 401;
}

export interface TvFetchResult {
  response: Response;
  /** The session with any hand-over progress applied; already saved. */
  session: StoredTvSession | null;
  /** How the server recognised the request; null when it did not or could not say. */
  recognised: TvAuthVia | null;
}

/**
 * At most two requests: a cookie-only probe, then the header if it was not
 * recognised. `now` is injectable for tests.
 */
export async function tvFetch(
  input: string,
  init: RequestInit,
  session: StoredTvSession | null,
  now: () => number = Date.now,
): Promise<TvFetchResult> {
  if (!session) {
    const response = await send(input, init, null);
    return { response, session: null, recognised: recognisedBy(response) };
  }

  const mode: TvAuthMode = authMode(session, now());
  const secret = session.tvSecret ?? null;

  let response = await send(input, init, mode === "header" ? secret : null);
  if (!tellsRecognition(response)) return { response, session, recognised: null };

  let outcome = applyAuthOutcome(session, mode, recognisedBy(response), now());

  if (outcome.retryWithHeader) {
    response = await send(input, init, secret);
    if (tellsRecognition(response)) {
      outcome = applyAuthOutcome(outcome.session, "header", recognisedBy(response), now());
    }
  }

  if (outcome.session !== session) updateStoredTvSession(outcome.session);
  return { response, session: outcome.session, recognised: recognisedBy(response) };
}
