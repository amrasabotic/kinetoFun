import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser, JwtPayload } from "@/types/auth";

// The route reads the cookie's payload and the current user, and may clear the
// cookie; all three are stand-ins here.
const state = vi.hoisted(() => ({
  payload: null as JwtPayload | null,
  user: null as AuthUser | null,
  cleared: 0,
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionPayload: async () => state.payload,
  destroySession: async () => {
    state.cleared += 1;
  },
}));

vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: async () => state.user }));

const { GET } = await import("./session-reset/route");

type Role = AuthUser["role"];

function cookie(role: Role) {
  state.payload = { sub: "u1", email: "a@example.com", name: "A", role, sid: "s1" };
}

function account(role: Role) {
  state.user = { id: "u1", email: "a@example.com", name: "A", role, createdAt: "2026-01-01T00:00:00Z" };
}

async function reset(next?: string) {
  const query = next === undefined ? "" : `?next=${encodeURIComponent(next)}`;
  const res = await GET(new NextRequest(`http://localhost/api/auth/session-reset${query}`));
  return { status: res.status, location: res.headers.get("location"), cache: res.headers.get("cache-control") };
}

beforeEach(() => {
  state.payload = null;
  state.user = null;
  state.cleared = 0;
});

describe("GET /api/auth/session-reset", () => {
  it("clears a revoked cookie and continues to the login page asked for", async () => {
    cookie("user");
    expect(await reset("/login?next=/tv/join/ABC234")).toEqual({
      status: 303,
      location: "/login?next=/tv/join/ABC234",
      cache: "no-store",
    });
    expect(state.cleared).toBe(1);
  });

  it("clears a demoted superadmin's cookie", async () => {
    cookie("superadmin");
    account("user");
    expect((await reset("/signup")).location).toBe("/signup");
    expect(state.cleared).toBe(1);
  });

  it("only continues without a cookie", async () => {
    expect((await reset("/login")).location).toBe("/login");
    expect(state.cleared).toBe(0);
  });

  it("never clears a valid session, whatever the link asks for", async () => {
    cookie("user");
    account("user");
    for (const next of ["/login", "/signup?next=/library", "//evil.com", undefined]) {
      expect((await reset(next)).location).toBe("/");
    }
    cookie("superadmin");
    account("superadmin");
    expect((await reset("/login")).location).toBe("/superadmin/dashboard");
    expect(state.cleared).toBe(0);
  });

  it("keeps a session whose admin claim is outdated", async () => {
    cookie("admin");
    account("user");
    expect((await reset("/login")).location).toBe("/");
    expect(state.cleared).toBe(0);
  });

  it("stays on the site for any next value", async () => {
    cookie("user");
    for (const next of ["//evil.com", "https://evil.com/login", "/\\evil.com", "/library", undefined]) {
      expect((await reset(next)).location).toBe("/login");
    }
  });
});
