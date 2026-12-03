import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hashTvSecret } from "@/lib/tv/pairing";
import { tvConfirmCode } from "@/lib/tv/confirm-code";
import type { AuthUser, UserRecord } from "@/types/auth";
import type { TvSessionWithDevice } from "@/lib/data/tv-repository";

// The pairing routes run against in-memory stand-ins for the database, the
// session layer and cookies. The pairing rules and the limiter are the real ones.
const state = vi.hoisted(() => ({
  // getCurrentUser accepts any sign-in; getAccountUser only a full one.
  currentUser: null as AuthUser | null,
  accountUser: null as AuthUser | null,
  row: null as TvSessionWithDevice | null,
  users: new Map<string, UserRecord>(),
  ready: true,
  calls: [] as string[],
  created: [] as { scope?: string; maxAgeSeconds?: number }[],
  cookiesSet: [] as { name: string; value: string }[],
  createdSecretHash: null as string | null,
}));

vi.mock("@/lib/auth/dal", () => ({
  getAccountUser: async () => state.accountUser,
  getCurrentUser: async () => state.currentUser,
}));

vi.mock("@/lib/auth/repository", () => ({
  getUserRepository: () => ({ findById: async (id: string) => state.users.get(id) ?? null }),
}));

vi.mock("@/lib/auth/session", () => ({
  createSession: async (_user: AuthUser, _meta: unknown, options: { scope?: string; maxAgeSeconds?: number }) => {
    state.created.push(options);
    return "tv-token";
  },
  destroySession: async () => {},
  getSessionPayload: async () => (state.accountUser ? { sub: state.accountUser.id, sid: "phone-sid" } : null),
}));

vi.mock("@/lib/auth/jwt", () => ({ verifyToken: async () => ({ sub: "u1", sid: "new-tv-sid" }) }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: (name: string, value: string) => state.cookiesSet.push({ name, value }),
  }),
}));

vi.mock("@/lib/data/tv-repository", () => ({
  findByCode: async () => state.row,
  expireIfStale: async (row: TvSessionWithDevice) => row.status,
  findOrCreateDevice: async () => ({ id: "dev-1", status: "active" }),
  createTvSession: async (input: { secretHash: string }) => {
    state.createdSecretHash = input.secretHash;
    return { id: "row-2", pairing_code: "XYZ789", expires_at: "2999-01-01T00:00:00Z" };
  },
  endPreviousWaitingSession: async () => {},
  touchLastSeen: async () => {},
  findPairedUserName: async () => "Pat",
  endWaitingSession: async (id: string) => {
    state.calls.push(`endWaiting:${id}`);
  },
  markAuthenticated: async (id: string, userId: string, sid: string) => {
    state.calls.push(`markAuthenticated:${id}:${userId}:${sid}`);
    return state.row;
  },
  markEnded: async (id: string) => {
    state.calls.push(`markEnded:${id}`);
  },
  markReady: async (id: string, sid: string) => {
    state.calls.push(`markReady:${id}:${sid}`);
    return state.ready ? { replacedSessionId: state.row?.auth_session_id ?? null } : null;
  },
  revokeTvAuthSession: async (sid: string) => {
    state.calls.push(`revoke:${sid}`);
  },
  endPairing: async (id: string, sid: string | null) => {
    state.calls.push(`endPairing:${id}:${sid}`);
  },
}));

vi.stubEnv("JWT_SECRET", "test-secret-test-secret-test-secret-32");

const CODE = "ABC234";
const SECRET = "tv-secret-value";
const DAY_MS = 24 * 60 * 60 * 1000;
const LETTERS = tvConfirmCode(hashTvSecret(SECRET));
const WRONG = [...LETTERS].map((ch) => (ch === "A" ? "B" : "A")).join("");

function record(role: UserRecord["role"] = "user"): UserRecord {
  return { id: "u1", email: "p@example.com", password_hash: "x", name: "Pat", role, created_at: "2026-01-01T00:00:00Z" };
}

function authUser(role: AuthUser["role"] = "user"): AuthUser {
  return { id: "u1", email: "p@example.com", name: "Pat", role, createdAt: "" };
}

function pairing(overrides: Partial<TvSessionWithDevice> = {}): TvSessionWithDevice {
  return {
    id: "row-1",
    device_id: "dev-1",
    pairing_code: CODE,
    secret_hash: hashTvSecret(SECRET),
    status: "ready",
    user_id: "u1",
    auth_session_id: "old-tv-sid",
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    authenticated_at: new Date(Date.now() - DAY_MS).toISOString(),
    last_seen_at: null,
    device_status: "active",
    ...overrides,
  };
}

const waiting = () => pairing({ status: "waiting", user_id: null, auth_session_id: null, authenticated_at: null });
const params = { params: Promise.resolve({ code: CODE }) };

function tvRequest(path: string): NextRequest {
  return new NextRequest(`http://localhost/api/tv/session/${CODE}/${path}`, {
    method: "POST",
    headers: { cookie: `kf_tv_secret=${SECRET}`, "x-forwarded-for": "203.0.113.20" },
  });
}

/** A phone's join request; `body` null sends none. */
function phoneRequest(body: object | null = { confirmCode: LETTERS }): NextRequest {
  return new NextRequest(`http://localhost/api/tv/session/${CODE}/join`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.30" },
    body: body === null ? undefined : JSON.stringify(body),
  });
}

async function routes() {
  vi.resetModules();
  const [join, claim, create, poll] = await Promise.all([
    import("./session/[code]/join/route"),
    import("./session/[code]/claim/route"),
    import("./session/route"),
    import("./session/[code]/route"),
  ]);
  return { join: join.POST, claim: claim.POST, create: create.POST, poll: poll.GET };
}

function pollRequest(credential: "cookie" | "header" | "none"): NextRequest {
  const headers: Record<string, string> = { "x-forwarded-for": "203.0.113.40" };
  if (credential === "cookie") headers.cookie = `kf_tv_secret=${SECRET}`;
  if (credential === "header") headers["x-tv-secret"] = SECRET;
  return new NextRequest(`http://localhost/api/tv/session/${CODE}`, { headers });
}

beforeEach(() => {
  state.currentUser = null;
  state.accountUser = null;
  state.row = null;
  state.users.clear();
  state.ready = true;
  state.calls = [];
  state.created = [];
  state.cookiesSet = [];
  state.createdSecretHash = null;
});

describe("where the letters go", () => {
  it("are in the TV's create answer, matching its secret, and never cached", async () => {
    const { create } = await routes();
    const res = await create(new NextRequest("http://localhost/api/tv/session", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.41" },
      body: JSON.stringify({ deviceKey: "KF-TV-001" }),
    }));
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.confirmCode).toBe(tvConfirmCode(state.createdSecretHash!));
    expect(body.joinUrl).toMatch(/\/tv\/join\/XYZ789$/);
  });

  it("are in the TV's own poll while waiting, by cookie or by the older header", async () => {
    state.row = waiting();
    const { poll } = await routes();
    for (const credential of ["cookie", "header"] as const) {
      const res = await poll(pollRequest(credential), params);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ status: "waiting", confirmCode: LETTERS });
    }
  });

  it("are never in the answer to a phone or anyone without the secret", async () => {
    state.row = waiting();
    const { poll } = await routes();
    expect(await (await poll(pollRequest("none"), params)).json()).toEqual({ status: "waiting" });
  });

  it("are gone once the TV is paired", async () => {
    state.row = pairing();
    const { poll } = await routes();
    expect(await (await poll(pollRequest("cookie"), params)).json()).toEqual({ status: "ready", user: { name: "Pat" } });
  });
});

describe("join", () => {
  it("refuses a TV's player-only sign-in", async () => {
    state.row = waiting();
    state.currentUser = authUser();
    const { join } = await routes();
    expect((await join(phoneRequest(), params)).status).toBe(401);
    expect(state.calls).toEqual([]);
  });

  it("refuses admin and superadmin accounts", async () => {
    state.row = waiting();
    const { join } = await routes();
    for (const role of ["admin", "superadmin"] as const) {
      state.accountUser = authUser(role);
      const res = await join(phoneRequest(), params);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "admin_account" });
    }
    expect(state.calls).toEqual([]);
  });

  it("approves a waiting code with the letters on the TV and the phone's own sign-in", async () => {
    state.row = waiting();
    state.accountUser = authUser();
    const { join } = await routes();
    expect((await join(phoneRequest({ confirmCode: ` ${LETTERS.toLowerCase()} ` }), params)).status).toBe(200);
    expect(state.calls).toEqual(["markAuthenticated:row-1:u1:phone-sid"]);
  });

  it("asks for the letters before touching the code", async () => {
    state.row = waiting();
    state.accountUser = authUser();
    const { join } = await routes();
    for (const body of [null, {}, { confirmCode: "" }, { confirmCode: "   " }, { confirmCode: 1234 }, { confirmCode: null }]) {
      const res = await join(phoneRequest(body), params);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ code: "letters_required" });
    }
    expect(state.calls).toEqual([]);
  });

  it("ends the code on the fifth wrong try", async () => {
    state.row = waiting();
    state.accountUser = authUser();
    const { join } = await routes();
    for (let i = 0; i < 4; i++) {
      const res = await join(phoneRequest({ confirmCode: WRONG }), params);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ code: "wrong_code" });
    }
    expect(state.calls).toEqual([]);
    const fifth = await join(phoneRequest({ confirmCode: WRONG }), params);
    expect(fifth.status).toBe(410);
    expect(await fifth.json()).toMatchObject({ code: "too_many_tries" });
    // Only a code still waiting is ended, so a pairing that won the race stays.
    expect(state.calls).toEqual(["endWaiting:row-1"]);
  });

  it("lets the paired account repeat its join without the letters being checked again", async () => {
    state.row = pairing({ status: "authenticated" });
    state.accountUser = authUser();
    const { join } = await routes();
    expect((await join(phoneRequest({ confirmCode: WRONG }), params)).status).toBe(200);
    expect(state.calls).toEqual([]);
  });

  it("limits one account to ten tries in five minutes", async () => {
    state.row = pairing({ status: "ended" });
    state.accountUser = authUser();
    const { join } = await routes();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await join(phoneRequest(), params)).status);
    expect(statuses.slice(0, 10).every((status) => status === 410)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe("claim", () => {
  it("mints a TV-scoped sign-in that ends with the pairing, and revokes the one it replaced", async () => {
    state.row = pairing({ authenticated_at: new Date(Date.now() - 85 * DAY_MS).toISOString() });
    state.users.set("u1", record());
    const { claim } = await routes();
    const res = await claim(tvRequest("claim"), params);
    expect(res.status).toBe(200);
    expect(state.created).toHaveLength(1);
    expect(state.created[0].scope).toBe("tv");
    // Five days left of the ninety, give or take the test's own runtime.
    expect(Math.abs(state.created[0].maxAgeSeconds! - 5 * 24 * 60 * 60)).toBeLessThanOrEqual(5);
    expect(state.calls).toEqual(["markReady:row-1:new-tv-sid", "revoke:old-tv-sid"]);
  });

  it("ends the pairing of an admin account instead of signing it in", async () => {
    for (const role of ["admin", "superadmin"] as const) {
      state.calls = [];
      state.row = pairing();
      state.users.set("u1", record(role));
      const { claim } = await routes();
      const res = await claim(tvRequest("claim"), params);
      expect(res.status).toBe(410);
      expect(await res.json()).toMatchObject({ status: "ended" });
      expect(state.calls).toEqual(["endPairing:row-1:old-tv-sid"]);
    }
    expect(state.created).toEqual([]);
  });

  it("ends a pairing past its 90 days", async () => {
    state.row = pairing({ authenticated_at: new Date(Date.now() - 90 * DAY_MS - 1000).toISOString() });
    state.users.set("u1", record());
    const { claim } = await routes();
    expect((await claim(tvRequest("claim"), params)).status).toBe(410);
    expect(state.calls).toEqual(["endPairing:row-1:old-tv-sid"]);
    expect(state.created).toEqual([]);
  });

  it("ends a retired unit's pairing with its sign-in", async () => {
    state.row = pairing({ device_status: "retired" });
    state.users.set("u1", record());
    const { claim } = await routes();
    expect((await claim(tvRequest("claim"), params)).status).toBe(403);
    expect(state.calls).toEqual(["endPairing:row-1:old-tv-sid"]);
    expect(state.created).toEqual([]);
  });

  it("revokes the new sign-in when the pairing ended during the claim", async () => {
    state.row = pairing();
    state.users.set("u1", record());
    state.ready = false;
    const { claim } = await routes();
    const res = await claim(tvRequest("claim"), params);
    expect(res.status).toBe(410);
    expect(state.calls).toEqual(["markReady:row-1:new-tv-sid", "revoke:new-tv-sid"]);
    expect(state.cookiesSet).toContainEqual({ name: "kf_auth", value: "" });
  });
});
