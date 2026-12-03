import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/types/auth";

// Deleting one's own account: a superadmin goes through the guarded delete, so
// the last active one cannot remove itself.
const state = vi.hoisted(() => ({
  user: null as AuthUser | null,
  lastSuperadmin: false,
  calls: [] as string[],
}));

vi.mock("@/lib/auth/dal", () => ({
  getAccountUser: async () => state.user,
  getCurrentSession: async () => null,
}));
vi.mock("@/lib/auth/repository", () => ({
  getUserRepository: () => ({
    findById: async (id: string) => ({ id, password_hash: "hash" }),
    deleteAccount: async () => {
      state.calls.push("deleteAccount");
    },
  }),
}));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: async () => true }));
vi.mock("@/lib/auth/session", () => ({
  destroySession: async () => {
    state.calls.push("destroySession");
  },
}));
vi.mock("@/lib/data/admin-repository", async () => {
  const { LastSuperadminError } = await vi.importActual<typeof import("@/lib/data/last-superadmin")>(
    "@/lib/data/last-superadmin",
  );
  return {
    LastSuperadminError,
    deleteUser: async () => {
      if (state.lastSuperadmin) throw new LastSuperadminError();
      state.calls.push("deleteUser");
    },
  };
});

const person = (role: AuthUser["role"], id: string): AuthUser => ({ id, email: `${id}@example.com`, name: id, role, createdAt: "" });

async function remove() {
  vi.resetModules();
  const { DELETE } = await import("./me/route");
  return DELETE(new Request("http://localhost/api/auth/me", { method: "DELETE", body: JSON.stringify({ password: "pw" }) }));
}

beforeAll(async () => {
  await import("./me/route");
}, 30_000);

beforeEach(() => {
  state.lastSuperadmin = false;
  state.calls = [];
});

describe("DELETE /api/auth/me", () => {
  it("deletes a player's account directly", async () => {
    state.user = person("user", "p1");
    expect((await remove()).status).toBe(200);
    expect(state.calls).toEqual(["deleteAccount", "destroySession"]);
  });

  it("deletes a superadmin through the guarded delete", async () => {
    state.user = person("superadmin", "s1");
    expect((await remove()).status).toBe(200);
    expect(state.calls).toEqual(["deleteUser", "destroySession"]);
  });

  it("refuses to delete the last active superadmin and keeps the session", async () => {
    state.user = person("superadmin", "s2");
    state.lastSuperadmin = true;
    const res = await remove();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("At least one active superadmin must remain.");
    expect(state.calls).toEqual([]);
  });
});
