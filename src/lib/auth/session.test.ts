import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/types/auth";

// Session creation and "sign out everywhere" against stand-ins for the
// session rows, the TV pairings and the cookie store.
const state = vi.hoisted(() => ({
  calls: [] as string[],
  cookies: [] as { name: string; value: string; maxAge: number }[],
  failCreate: false,
  failEndOnCall: 0,
  endCalls: 0,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: (name: string, value: string, options: { maxAge: number }) =>
      state.cookies.push({ name, value, maxAge: options.maxAge }),
  }),
}));

vi.mock("./session-repository", () => ({
  getSessionRepository: () => ({
    create: async () => {
      if (state.failCreate) throw new Error("row write failed");
      state.calls.push("create");
    },
    deleteAllForUser: async () => {
      state.calls.push("delete all");
    },
  }),
}));

vi.mock("@/lib/data/tv-repository", () => ({
  endTvPairingsForUser: async () => {
    state.endCalls += 1;
    if (state.endCalls === state.failEndOnCall) throw new Error("update failed");
    state.calls.push("end pairings");
  },
}));

vi.stubEnv("JWT_SECRET", "test-secret-test-secret-test-secret-32");

const user: AuthUser = { id: "u1", email: "p@example.com", name: "Pat", role: "user", createdAt: "" };

beforeEach(() => {
  state.calls = [];
  state.cookies = [];
  state.failCreate = false;
  state.failEndOnCall = 0;
  state.endCalls = 0;
});

describe("createSession", () => {
  it("fails the sign-in when its session row cannot be written", async () => {
    const { createSession } = await import("./session");
    state.failCreate = true;
    await expect(createSession(user)).rejects.toThrow("row write failed");
    expect(state.cookies).toEqual([]);
  });

  it("gives a TV sign-in its scope and the lifetime asked for", async () => {
    const { createSession } = await import("./session");
    const { verifyToken } = await import("./jwt");
    const token = await createSession(user, {}, { scope: "tv", maxAgeSeconds: 3600 });
    const payload = await verifyToken(token);
    expect(payload).toMatchObject({ scope: "tv" });
    expect(payload!.exp! - payload!.iat!).toBe(3600);
    expect(state.cookies).toEqual([{ name: "kf_auth", value: token, maxAge: 3600 }]);
  });
});

describe("destroyAllSessions", () => {
  it("ends TV pairings before and after deleting every session, then clears the cookie", async () => {
    const { destroyAllSessions } = await import("./session");
    await destroyAllSessions("u1");
    expect(state.calls).toEqual(["end pairings", "delete all", "end pairings"]);
    expect(state.cookies).toEqual([{ name: "kf_auth", value: "", maxAge: 0 }]);
  });

  it("still deletes the sessions when ending pairings fails, then reports the failure", async () => {
    const { destroyAllSessions } = await import("./session");
    state.failEndOnCall = 1;
    await expect(destroyAllSessions("u1")).rejects.toThrow("update failed");
    expect(state.calls).toEqual(["delete all", "end pairings"]);
    expect(state.cookies).toEqual([{ name: "kf_auth", value: "", maxAge: 0 }]);
  });
});
