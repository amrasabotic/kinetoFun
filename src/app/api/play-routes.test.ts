import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/types/auth";

// The score and play-session routes against stand-ins for the session and the
// database. The limiter is the real one.
const state = vi.hoisted(() => ({
  user: null as AuthUser | null,
  playable: true,
  owned: true,
  submitted: [] as { userId: string; gameId: string; score: number }[],
  award: { eligible: false, reason: "session_too_short" } as unknown,
  awardThrows: false,
  ended: [] as string[],
}));

vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/data/games-repository", () => ({ isPlayableGame: async () => state.playable }));
vi.mock("@/lib/data/sessions-repository", () => ({
  isOwnedSession: async () => state.owned,
  createSession: async () => "11111111-2222-4333-8444-555555555555",
  endSession: async (id: string) => {
    state.ended.push(id);
  },
}));
vi.mock("@/lib/data/scores-repository", () => ({
  submitScore: async (userId: string, gameId: string, score: number) => {
    state.submitted.push({ userId, gameId, score });
    return { id: "score-1", userId, gameId, score };
  },
}));
vi.mock("@/lib/rewards/service", () => ({
  awardForCompletedGame: async () => {
    if (state.awardThrows) throw new Error("database unavailable");
    return state.award;
  },
}));
vi.mock("@/lib/rewards/shop-service", () => ({ getWorldAccess: async () => ({ open: true }) }));

const SESSION = "3f0c8f9e-3c55-4c5a-9d2e-2a7b1d6f4e10";

async function routes() {
  vi.resetModules();
  const [scores, sessions, session] = await Promise.all([
    import("./scores/route"),
    import("./sessions/route"),
    import("./sessions/[id]/route"),
  ]);
  return { score: scores.POST, start: sessions.POST, end: session.PATCH };
}

const post = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as never;

const scoreBody = (over: Record<string, unknown> = {}) => ({
  gameId: "dino-runner",
  score: 1234,
  sessionId: SESSION,
  ...over,
});

const endRequest = (id: string) =>
  [new Request(`http://localhost/api/sessions/${id}`, { method: "PATCH" }) as never, { params: Promise.resolve({ id }) }] as const;

// The first import compiles the route modules, which can take seconds on a
// busy machine; each test then re-imports them for a fresh limiter.
beforeAll(async () => {
  await routes();
}, 30_000);

beforeEach(() => {
  state.user = { id: "u1", email: "p@example.com", name: "Pat", role: "user", createdAt: "" };
  state.playable = true;
  state.owned = true;
  state.submitted = [];
  state.award = { eligible: false, reason: "session_too_short" };
  state.awardThrows = false;
  state.ended = [];
});

describe("POST /api/scores", () => {
  it("requires the play session the score belongs to", async () => {
    const { score } = await routes();
    for (const sessionId of [undefined, "not-a-session"]) {
      const res = await score(post("/api/scores", scoreBody({ sessionId })));
      expect(res.status).toBe(422);
      expect((await res.json()).error).toBe("This play session was not found.");
    }
    expect(state.submitted).toEqual([]);
  });

  it("accepts scores up to the cap and refuses higher ones", async () => {
    const { score } = await routes();
    const over = await score(post("/api/scores", scoreBody({ score: 10_000_001 })));
    expect(over.status).toBe(422);
    expect((await over.json()).error).toBe("Score is out of range.");
    expect((await score(post("/api/scores", scoreBody({ score: 10_000_000 })))).status).toBe(201);
    expect(state.submitted.map((s) => s.score)).toEqual([10_000_000]);
  });

  it("refuses a game that is not playable and a session the caller does not own", async () => {
    const { score } = await routes();
    state.playable = false;
    const missingGame = await score(post("/api/scores", scoreBody()));
    expect(missingGame.status).toBe(404);
    expect((await missingGame.json()).error).toBe("This game isn't available.");

    state.playable = true;
    state.owned = false;
    const foreignSession = await score(post("/api/scores", scoreBody()));
    expect(foreignSession.status).toBe(404);
    expect((await foreignSession.json()).error).toBe("This play session was not found.");
    expect(state.submitted).toEqual([]);
  });

  it("reports the XP of a rewarded game and none otherwise", async () => {
    const { score } = await routes();
    const rewards = { ticketsEarned: 5, lines: [], newBadges: [], streak: { current: 1, best: 1 }, balance: 5, dailyLimitReached: false };
    state.award = { eligible: true, xpEarned: 123, result: rewards };
    const paid = await score(post("/api/scores", scoreBody()));
    expect(paid.status).toBe(201);
    expect(await paid.json()).toMatchObject({ xpEarned: 123, rewards });

    state.award = { eligible: false, reason: "already_rewarded" };
    expect(await (await score(post("/api/scores", scoreBody()))).json()).toMatchObject({ xpEarned: 0, rewards: null });
  });

  it("keeps the score when the reward step fails", async () => {
    const { score } = await routes();
    state.awardThrows = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await score(post("/api/scores", scoreBody()));
    error.mockRestore();
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ xpEarned: 0, rewards: null });
    expect(state.submitted).toHaveLength(1);
  });

  it("limits each account to 30 scores in five minutes", async () => {
    const { score } = await routes();
    for (let i = 0; i < 30; i++) {
      expect((await score(post("/api/scores", scoreBody()))).status).toBe(201);
    }
    const blocked = await score(post("/api/scores", scoreBody()));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();

    state.user = { ...state.user!, id: "u2" };
    expect((await score(post("/api/scores", scoreBody()))).status).toBe(201);
  });
});

describe("POST /api/sessions", () => {
  it("starts a session only for a playable game with a valid id", async () => {
    const { start } = await routes();
    expect((await start(post("/api/sessions", { gameId: "Bad_Id" }))).status).toBe(422);

    state.playable = false;
    const missing = await start(post("/api/sessions", { gameId: "kf-e2e-no-such-game" }));
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe("This game isn't available.");

    state.playable = true;
    const started = await start(post("/api/sessions", { gameId: "dino-runner" }));
    expect(started.status).toBe(201);
    expect((await started.json()).sessionId).toBe("11111111-2222-4333-8444-555555555555");
  });
});

describe("PATCH /api/sessions/[id]", () => {
  it("answers 404 for an id that cannot be a session and ends a real one", async () => {
    const { end } = await routes();
    expect((await end(...endRequest("not-a-session"))).status).toBe(404);
    expect(state.ended).toEqual([]);
    expect((await end(...endRequest(SESSION))).status).toBe(200);
    expect(state.ended).toEqual([SESSION]);
  });
});
