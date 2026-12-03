import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/types/auth";
import type { TvPairingRow } from "@/lib/data/tv-repository";

// The Settings TV list routes against stand-ins for the session and the
// database. The limiter is the real one.
const state = vi.hoisted(() => ({
  accountUser: null as AuthUser | null,
  rows: [] as TvPairingRow[],
  listed: [] as { userId: string; cutoff: string }[],
  ended: [] as { id: string; userId: string }[],
  endResult: true,
}));

vi.mock("@/lib/auth/dal", () => ({ getAccountUser: async () => state.accountUser }));

vi.mock("@/lib/data/tv-repository", () => ({
  listActivePairingsForUser: async (userId: string, cutoff: string) => {
    state.listed.push({ userId, cutoff });
    return state.rows;
  },
  endPairingForUser: async (id: string, userId: string) => {
    state.ended.push({ id, userId });
    return state.endResult;
  },
}));

const ID = "3f0c8f9e-3c55-4c5a-9d2e-2a7b1d6f4e10";
const DAY_MS = 24 * 60 * 60 * 1000;

async function routes() {
  vi.resetModules();
  const [list, one] = await Promise.all([import("./pairings/route"), import("./pairings/[id]/route")]);
  return { list: list.GET, end: one.DELETE };
}

const del = (id: string) => [new Request(`http://localhost/api/tv/pairings/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) }] as const;

beforeEach(() => {
  state.accountUser = { id: "u1", email: "p@example.com", name: "Pat", role: "user", createdAt: "" };
  state.rows = [];
  state.listed = [];
  state.ended = [];
  state.endResult = true;
});

describe("GET /api/tv/pairings", () => {
  it("refuses a sign-in that may not manage the account", async () => {
    state.accountUser = null;
    const { list } = await routes();
    expect((await list()).status).toBe(401);
    expect(state.listed).toEqual([]);
  });

  it("lists the caller's live pairings of the last 90 days, naming units but not browsers", async () => {
    state.rows = [
      { id: "a", authenticated_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-02T10:00:00Z", device_key: "KF-TV-001" },
      { id: "b", authenticated_at: "2026-11-30T10:00:00Z", last_seen_at: null, device_key: "kf-tv-web-ab12cd34" },
      { id: "c", authenticated_at: "2026-11-29T10:00:00Z", last_seen_at: null, device_key: "kf-tv-anon-0011223344556677" },
    ];
    const { list } = await routes();
    const res = await list();
    expect(res.status).toBe(200);
    expect((await res.json()).pairings).toEqual([
      { id: "a", connectedAt: "2026-12-01T10:00:00Z", lastSignInAt: "2026-12-02T10:00:00Z", unit: "KF-TV-001" },
      { id: "b", connectedAt: "2026-11-30T10:00:00Z", lastSignInAt: null, unit: null },
      { id: "c", connectedAt: "2026-11-29T10:00:00Z", lastSignInAt: null, unit: null },
    ]);
    expect(state.listed[0].userId).toBe("u1");
    expect(Math.abs(Date.now() - 90 * DAY_MS - Date.parse(state.listed[0].cutoff))).toBeLessThan(5000);
  });
});

describe("DELETE /api/tv/pairings/[id]", () => {
  it("refuses a sign-in that may not manage the account", async () => {
    state.accountUser = null;
    const { end } = await routes();
    expect((await end(...del(ID))).status).toBe(401);
    expect(state.ended).toEqual([]);
  });

  it("answers 404 for an id that is not a UUID, without a query", async () => {
    const { end } = await routes();
    expect((await end(...del("not-a-uuid"))).status).toBe(404);
    expect(state.ended).toEqual([]);
  });

  it("ends only the caller's pairing, and answers 404 when nothing was live", async () => {
    const { end } = await routes();
    expect((await end(...del(ID))).status).toBe(200);
    expect(state.ended).toEqual([{ id: ID, userId: "u1" }]);

    state.endResult = false;
    expect((await end(...del(ID))).status).toBe(404);
  });

  it("limits one account to 60 list or disconnect calls in five minutes", async () => {
    const { list, end } = await routes();
    for (let i = 0; i < 30; i++) expect((await list()).status).toBe(200);
    for (let i = 0; i < 30; i++) expect((await end(...del(ID))).status).toBe(200);
    expect((await list()).status).toBe(429);
  });
});
