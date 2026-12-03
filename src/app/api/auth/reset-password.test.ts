import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRecord } from "@/types/auth";

const state = vi.hoisted(() => ({
  user: null as UserRecord | null,
  validHash: null as string | null,
  calls: [] as string[],
}));

vi.mock("@/lib/auth/repository", () => ({
  getUserRepository: () => ({
    findById: async () => state.user,
    updatePassword: async () => {
      state.calls.push("updatePassword");
    },
  }),
}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: async (password: string) => `hash:${password}`,
}));

vi.mock("@/lib/auth/session", () => ({
  destroyAllSessions: async () => {},
}));

vi.mock("@/lib/auth/password-reset-repository", () => ({
  getPasswordResetRepository: () => ({
    findValid: async (tokenHash: string) =>
      tokenHash === state.validHash
        ? { id: "row", userId: "u1", tokenHash, expiresAt: "2999-01-01T00:00:00Z", usedAt: null }
        : null,
    markUsed: async () => {
      state.calls.push("markUsed");
    },
    invalidateForUser: async (userId: string) => {
      state.calls.push(`invalidateForUser:${userId}`);
    },
  }),
}));

function user(role: UserRecord["role"]): UserRecord {
  return {
    id: "u1",
    email: "owner@example.com",
    password_hash: "hash:old",
    name: "Owner",
    role,
    created_at: "2026-01-01T00:00:00Z",
  };
}

async function reset(password: string) {
  vi.resetModules();
  const { POST } = await import("./reset-password/route");
  return POST(
    new Request("http://localhost/api/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify({ token: "reset-token", password }),
    }),
  );
}

beforeEach(() => {
  state.calls = [];
  state.validHash = createHash("sha256").update("reset-token").digest("hex");
});

describe("reset-password", () => {
  it("refuses a short password for an admin before the token or password changes", async () => {
    for (const role of ["admin", "superadmin"] as const) {
      state.user = user(role);
      state.calls = [];
      const res = await reset("short-pw-1");
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "Admin passwords must be at least 12 characters.",
      });
      expect(state.calls).toEqual([]);
    }
  });

  it("accepts a 12 character password for an admin", async () => {
    state.user = user("admin");
    expect((await reset("twelve-char1")).status).toBe(200);
  });

  it("keeps the normal minimum for a player", async () => {
    state.user = user("user");
    expect((await reset("short-pw-1")).status).toBe(200);
  });

  it("ends every other reset link of the user after a reset", async () => {
    state.user = user("user");
    expect((await reset("new-password-1")).status).toBe(200);
    expect(state.calls).toEqual(["updatePassword", "markUsed", "invalidateForUser:u1"]);
  });
});
