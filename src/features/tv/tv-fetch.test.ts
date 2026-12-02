import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readStoredTvSession, storeTvSession } from "./session-storage";
import { COOKIE_SETTLE_MS, type StoredTvSession } from "./stored-session";
import { tvFetch } from "./tv-fetch";

const SECRET = "legacy-secret";
const T0 = 1_800_000_000_000;

const legacy: StoredTvSession = {
  sessionId: "s1",
  pairingCode: "ABC234",
  expiresAt: "2026-12-01T10:00:00.000Z",
  joinUrl: "https://kineto.fun/tv/join/ABC234",
  tvSecret: SECRET,
};

/** A browser holding one cookie jar entry, talking to a server that behaves like the real one. */
function fakeServer(options: { setsCookie?: boolean } = {}) {
  const setsCookie = options.setsCookie ?? true;
  let cookie: string | null = null;
  const calls: Array<{ header: string | null; cookie: string | null }> = [];

  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const header = new Headers(init?.headers).get("x-tv-secret");
    calls.push({ header, cookie });
    const headers = new Headers();
    if (cookie === SECRET) {
      headers.set("x-tv-auth", "cookie");
    } else if (header === SECRET && setsCookie) {
      headers.set("x-tv-auth", "header");
      cookie = SECRET;
    }
    return new Response(JSON.stringify({ status: "waiting" }), { status: 200, headers });
  });

  return {
    fetchMock,
    calls,
    loseCookie: () => {
      cookie = null;
    },
  };
}

/** A clock the test moves by hand. */
function clock(start = T0) {
  let time = start;
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tvFetch hand-over from a stored secret to the cookie", () => {
  it("keeps the secret while the cookie settles, then proves the cookie alone and drops it", async () => {
    const server = fakeServer();
    const time = clock();
    vi.stubGlobal("fetch", server.fetchMock);
    storeTvSession(legacy);

    let current: StoredTvSession | null = legacy;

    ({ session: current } = await tvFetch("/api/tv/session/ABC234", {}, current, time.now));
    expect(server.calls[0]).toEqual({ header: SECRET, cookie: null });
    expect(readStoredTvSession()?.tvSecret).toBe(SECRET);
    expect(readStoredTvSession()?.cookieIssuedAt).toBe(T0);

    // Inside the settling window the header is still sent and the secret stays.
    time.advance(COOKIE_SETTLE_MS - 1);
    ({ session: current } = await tvFetch("/api/tv/session/ABC234", {}, current, time.now));
    expect(server.calls[1]).toEqual({ header: SECRET, cookie: SECRET });
    expect(readStoredTvSession()?.tvSecret).toBe(SECRET);

    time.advance(1);
    ({ session: current } = await tvFetch("/api/tv/session/ABC234", {}, current, time.now));
    expect(server.calls[2]).toEqual({ header: null, cookie: SECRET });
    expect(readStoredTvSession()?.tvSecret).toBeUndefined();

    await tvFetch("/api/tv/session/ABC234", {}, current, time.now);
    expect(server.calls[3]).toEqual({ header: null, cookie: SECRET });
    expect(server.fetchMock).toHaveBeenCalledTimes(4);
  });

  it("still authenticates after a power cut inside the settling window", async () => {
    const server = fakeServer();
    const time = clock();
    vi.stubGlobal("fetch", server.fetchMock);
    storeTvSession(legacy);

    const first = await tvFetch("/api/tv/session/ABC234", {}, legacy, time.now);
    // The cookie never reached the disk; the stored secret did.
    server.loseCookie();
    time.advance(10_000);

    const result = await tvFetch("/api/tv/session/ABC234", {}, first.session, time.now);
    expect(result.recognised).toBe("header");
    expect(result.session?.tvSecret).toBe(SECRET);
  });

  it("keeps the secret and falls back to the header when the cookie is not recognised", async () => {
    const server = fakeServer();
    const time = clock();
    vi.stubGlobal("fetch", server.fetchMock);
    storeTvSession(legacy);

    let { session } = await tvFetch("/api/tv/session/ABC234", {}, legacy, time.now);
    time.advance(COOKIE_SETTLE_MS);
    server.loseCookie();

    const result = await tvFetch("/api/tv/session/ABC234", {}, session, time.now);
    session = result.session as StoredTvSession;

    // The unrecognised probe is followed at once by the header, which succeeds
    // and sets a new cookie, so the settling period starts again.
    expect(server.calls.slice(1).map((c) => c.header)).toEqual([null, SECRET]);
    expect(result.response.headers.get("x-tv-auth")).toBe("header");
    expect(session.tvSecret).toBe(SECRET);
    expect(session.probeFailures).toBe(1);
    expect(session.cookieIssuedAt).toBe(time.now());
    expect(readStoredTvSession()?.tvSecret).toBe(SECRET);
  });

  it("never drops the secret when the server does not issue a cookie", async () => {
    const server = fakeServer({ setsCookie: false });
    const time = clock();
    vi.stubGlobal("fetch", server.fetchMock);
    storeTvSession(legacy);

    let session: StoredTvSession | null = legacy;
    for (let i = 0; i < 5; i += 1) {
      ({ session } = await tvFetch("/api/tv/session/ABC234", {}, session, time.now));
      time.advance(COOKIE_SETTLE_MS);
    }
    expect(server.calls.every((c) => c.header === SECRET)).toBe(true);
    expect(readStoredTvSession()?.tvSecret).toBe(SECRET);
  });

  it("sends no secret for a session that never stored one", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    const fresh = { ...legacy };
    delete fresh.tvSecret;
    storeTvSession(fresh);

    await tvFetch("/api/tv/session/ABC234", {}, fresh);
    expect(server.calls[0].header).toBeNull();
    expect(server.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports that a session with no stored secret was not recognised", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    const fresh = { ...legacy };
    delete fresh.tvSecret;

    const result = await tvFetch("/api/tv/session/ABC234", {}, fresh);
    expect(result.recognised).toBeNull();
  });

  it("does not bring back a session that was cleared while the request was in flight", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    // Nothing stored: the session was cleared or replaced.
    await tvFetch("/api/tv/session/ABC234", {}, legacy);
    expect(readStoredTvSession()).toBeNull();
  });

  it("does not treat a rate-limited answer as a failed probe", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const probing = { ...legacy, cookieIssuedAt: T0 };
    storeTvSession(probing);

    const { session, response } = await tvFetch(
      "/api/tv/session/ABC234",
      {},
      probing,
      () => T0 + COOKIE_SETTLE_MS,
    );
    expect(response.status).toBe(429);
    expect(session).toBe(probing);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
