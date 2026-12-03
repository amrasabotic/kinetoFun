import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JwtPayload, UserRecord } from "@/types/auth";

// The page guards read the cookie, the session row and the user; all three are
// stand-ins here. `redirect` throws, as the real one does.
const state = vi.hoisted(() => ({
  payload: null as JwtPayload | null,
  sessionRowExists: true,
  user: null as UserRecord | null,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

vi.mock("./session", () => ({ getSessionPayload: async () => state.payload }));

vi.mock("./session-repository", () => ({
  getSessionRepository: () => ({
    findValid: async (sid: string) =>
      state.sessionRowExists && state.payload
        ? { id: sid, userId: state.payload.sub, expiresAt: "2999-01-01T00:00:00Z" }
        : null,
  }),
}));

vi.mock("./repository", () => ({
  getUserRepository: () => ({ findById: async () => state.user }),
}));

type Role = UserRecord["role"];

function signedIn(
  cookieRole: Role,
  accountRole: Role | null,
  { revoked = false, active = true, tv = false, withSid = true } = {},
) {
  state.payload = {
    sub: "u1",
    email: "a@example.com",
    name: "A",
    role: cookieRole,
    ...(withSid ? { sid: "s1" } : {}),
    ...(tv ? { scope: "tv" as const } : {}),
  };
  state.sessionRowExists = !revoked;
  state.user =
    accountRole === null
      ? null
      : {
          id: "u1",
          email: "a@example.com",
          password_hash: "x",
          name: "A",
          role: accountRole,
          created_at: "2026-01-01T00:00:00Z",
          active,
        };
}

async function guards() {
  vi.resetModules();
  return import("./dal");
}

beforeEach(() => {
  state.payload = null;
  state.sessionRowExists = true;
  state.user = null;
});

describe("requireSuperAdmin", () => {
  it("sends a revoked superadmin cookie to the reset route instead of back to /", async () => {
    signedIn("superadmin", "superadmin", { revoked: true });
    const { requireSuperAdmin } = await guards();
    await expect(requireSuperAdmin()).rejects.toThrow("redirect:/api/auth/session-reset");
  });

  it("sends a demoted superadmin's cookie to the reset route", async () => {
    signedIn("superadmin", "user");
    const { requireSuperAdmin } = await guards();
    await expect(requireSuperAdmin()).rejects.toThrow("redirect:/api/auth/session-reset");
  });

  it("sends a suspended superadmin's cookie to the reset route", async () => {
    signedIn("superadmin", "superadmin", { active: false });
    const { requireSuperAdmin } = await guards();
    await expect(requireSuperAdmin()).rejects.toThrow("redirect:/api/auth/session-reset");
  });

  it("sends a valid player or admin to /", async () => {
    signedIn("user", "user");
    const first = await guards();
    await expect(first.requireSuperAdmin()).rejects.toThrow(/^redirect:\/$/);

    signedIn("admin", "admin");
    const second = await guards();
    await expect(second.requireSuperAdmin()).rejects.toThrow(/^redirect:\/$/);
  });

  it("sends a visitor without a cookie to /", async () => {
    const { requireSuperAdmin } = await guards();
    await expect(requireSuperAdmin()).rejects.toThrow(/^redirect:\/$/);
  });

  it("returns a valid superadmin", async () => {
    signedIn("superadmin", "superadmin");
    const { requireSuperAdmin } = await guards();
    await expect(requireSuperAdmin()).resolves.toMatchObject({ id: "u1", role: "superadmin" });
  });
});

describe("requireUser", () => {
  it("sends a revoked cookie to the reset route and no cookie to /login", async () => {
    signedIn("user", "user", { revoked: true });
    const first = await guards();
    await expect(first.requireUser()).rejects.toThrow("redirect:/api/auth/session-reset");

    state.payload = null;
    const second = await guards();
    await expect(second.requireUser()).rejects.toThrow(/^redirect:\/login$/);
  });

  it("returns a valid user", async () => {
    signedIn("user", "user");
    const { requireUser } = await guards();
    await expect(requireUser()).resolves.toMatchObject({ id: "u1" });
  });
});

describe("requireAdmin", () => {
  it("returns an admin even when the cookie still says player", async () => {
    signedIn("user", "admin");
    const { requireAdmin } = await guards();
    await expect(requireAdmin()).resolves.toMatchObject({ role: "admin" });
  });

  it("sends a demoted admin to / without clearing the session", async () => {
    signedIn("admin", "user");
    const { requireAdmin } = await guards();
    await expect(requireAdmin()).rejects.toThrow(/^redirect:\/$/);
  });
});

describe("a TV's player-only sign-in", () => {
  it("counts for playing but not for the account", async () => {
    signedIn("user", "user", { tv: true });
    const { getCurrentUser, getAccountUser, getCurrentSession } = await guards();
    await expect(getCurrentUser()).resolves.toMatchObject({ id: "u1" });
    await expect(getAccountUser()).resolves.toBeNull();
    await expect(getCurrentSession()).resolves.toMatchObject({ scope: "tv" });
  });

  it("passes no page guard and keeps its cookie", async () => {
    signedIn("user", "user", { tv: true });
    const first = await guards();
    await expect(first.requireUser()).rejects.toThrow(/^redirect:\/login$/);

    signedIn("superadmin", "superadmin", { tv: true });
    const second = await guards();
    await expect(second.requireSuperAdmin()).rejects.toThrow(/^redirect:\/$/);
  });

  it("leaves a full sign-in its account", async () => {
    signedIn("user", "user");
    const { getAccountUser, getCurrentSession } = await guards();
    await expect(getAccountUser()).resolves.toMatchObject({ id: "u1" });
    await expect(getCurrentSession()).resolves.toMatchObject({ scope: "account" });
  });
});

describe("a token without a session id", () => {
  it("is refused, and its cookie is treated as stale", async () => {
    signedIn("user", "user", { withSid: false });
    const { getCurrentUser, requireUser } = await guards();
    await expect(getCurrentUser()).resolves.toBeNull();
    await expect(requireUser()).rejects.toThrow("redirect:/api/auth/session-reset");
  });
});
