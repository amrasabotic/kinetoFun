import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRecord } from "@/types/auth";

// The routes run against in-memory stand-ins for the database, password
// hashing, cookies and mail. The limiter is the real one.
const state = vi.hoisted(() => ({
  users: new Map<string, UserRecord>(),
  resetTokens: new Map<string, string>(),
  currentUserId: null as string | null,
}));

vi.mock("@/lib/auth/repository", () => ({
  getUserRepository: () => ({
    findByEmail: async (email: string) =>
      [...state.users.values()].find((u) => u.email === email.toLowerCase()) ?? null,
    findById: async (id: string) => state.users.get(id) ?? null,
    update: async (id: string) => state.users.get(id)!,
    updatePassword: async (id: string, passwordHash: string) => {
      state.users.get(id)!.password_hash = passwordHash;
    },
    deleteAccount: async (id: string) => {
      state.users.delete(id);
    },
  }),
}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: async (password: string) => `hash:${password}`,
  verifyPassword: async (password: string, hash: string) => hash === `hash:${password}`,
}));

vi.mock("@/lib/auth/session", () => ({
  createSession: async () => "token",
  destroySession: async () => {},
  destroyAllSessions: async () => {},
}));

vi.mock("@/lib/auth/dal", () => {
  const currentUser = async () => {
    const record = state.currentUserId ? state.users.get(state.currentUserId) : undefined;
    return record
      ? { id: record.id, email: record.email, name: record.name, role: record.role, createdAt: record.created_at }
      : null;
  };
  return { getCurrentUser: currentUser, getAccountUser: currentUser };
});

vi.mock("@/lib/auth/password-reset-repository", () => ({
  getPasswordResetRepository: () => ({
    create: async () => {},
    findValid: async (tokenHash: string) => {
      const userId = state.resetTokens.get(tokenHash);
      return userId
        ? { id: "token-row", userId, tokenHash, expiresAt: "2999-01-01T00:00:00Z", usedAt: null }
        : null;
    },
    markUsed: async (tokenHash: string) => {
      state.resetTokens.delete(tokenHash);
    },
    invalidateForUser: async () => {},
  }),
}));

vi.mock("@/lib/email/resend", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLocale: async () => "en" }));

const EMAIL = "owner@example.com";
const PASSWORD = "right-password-1";
const WRONG = "wrong-password-1";

// A fresh module registry per test gives every test its own limiter state,
// shared by all four routes within the test.
async function routes() {
  vi.resetModules();
  const [login, forgot, reset, me] = await Promise.all([
    import("./login/route"),
    import("./forgot-password/route"),
    import("./reset-password/route"),
    import("./me/route"),
  ]);
  return {
    login: login.POST,
    forgot: forgot.POST,
    reset: reset.POST,
    patchMe: me.PATCH,
    deleteMe: me.DELETE,
  };
}

function request(method: string, body: unknown, address: string): Request {
  return new Request("http://localhost/api/auth", {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": address },
    body: JSON.stringify(body),
  });
}

const post = (body: unknown, address: string) => request("POST", body, address);

beforeEach(() => {
  state.users.clear();
  state.resetTokens.clear();
  state.users.set("u1", {
    id: "u1",
    email: EMAIL,
    password_hash: `hash:${PASSWORD}`,
    name: "Owner",
    role: "user",
    created_at: "2026-01-01T00:00:00Z",
  });
  state.currentUserId = "u1";
});

describe("login limits", () => {
  it("stops one address after five tries without spending the email's budget", async () => {
    const { login } = await routes();
    for (let i = 0; i < 5; i++) {
      expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.1"))).status).toBe(401);
    }
    expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.1"))).status).toBe(429);

    // The blocked sixth try was not counted for the email: five more still answer.
    for (let i = 0; i < 5; i++) {
      expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.2"))).status).toBe(401);
    }
    expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.3"))).status).toBe(429);
  });

  it("locks an email after ten tries from any addresses, the right password included", async () => {
    const { login } = await routes();
    for (let i = 1; i <= 10; i++) {
      expect((await login(post({ email: EMAIL, password: WRONG }, `198.51.100.${i}`))).status).toBe(401);
    }
    expect((await login(post({ email: EMAIL, password: PASSWORD }, "198.51.100.50"))).status).toBe(429);
    expect(
      (await login(post({ email: EMAIL.toUpperCase(), password: WRONG }, "198.51.100.51"))).status,
    ).toBe(429);
  });

  it("ignores client-written entries left of the proxy's address", async () => {
    const { login } = await routes();
    for (let i = 1; i <= 20; i++) {
      const res = await login(post({ email: `nobody-${i}@example.com`, password: WRONG }, `192.0.2.${i}, 203.0.113.7`));
      expect(res.status).toBe(401);
    }
    const res = await login(post({ email: "nobody-21@example.com", password: WRONG }, "192.0.2.21, 203.0.113.7"));
    expect(res.status).toBe(429);
  });

  it("clears both counts on success", async () => {
    const { login } = await routes();
    for (let i = 0; i < 4; i++) await login(post({ email: EMAIL, password: WRONG }, "203.0.113.9"));
    expect((await login(post({ email: EMAIL, password: PASSWORD }, "203.0.113.9"))).status).toBe(200);

    // Without the address reset the next try here would be blocked at once.
    for (let i = 0; i < 5; i++) {
      expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.9"))).status).toBe(401);
    }
    // Without the email reset the email would already be at ten.
    for (let i = 0; i < 5; i++) {
      expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.10"))).status).toBe(401);
    }
    expect((await login(post({ email: EMAIL, password: WRONG }, "203.0.113.11"))).status).toBe(429);
  });

  it("ends an email lock with a password reset", async () => {
    const { login, reset } = await routes();
    for (let i = 1; i <= 10; i++) await login(post({ email: EMAIL, password: WRONG }, `198.51.100.${i}`));
    expect((await login(post({ email: EMAIL, password: PASSWORD }, "198.51.100.60"))).status).toBe(429);

    state.resetTokens.set(createHash("sha256").update("reset-token").digest("hex"), "u1");
    const res = await reset(post({ token: "reset-token", password: "new-password-2" }, "198.51.100.61"));
    expect(res.status).toBe(200);

    expect((await login(post({ email: EMAIL, password: "new-password-2" }, "198.51.100.62"))).status).toBe(200);
  });
});

describe("forgot-password limits", () => {
  it("allows three requests per email per hour across addresses", async () => {
    const { forgot } = await routes();
    const statuses: number[] = [];
    for (let i = 1; i <= 4; i++) {
      statuses.push((await forgot(post({ email: "nobody@example.com" }, `198.51.100.${i}`))).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});

describe("account limits", () => {
  it("caps delete-account password tries per account, not per address", async () => {
    const { deleteMe } = await routes();
    const statuses: number[] = [];
    for (let i = 1; i <= 6; i++) {
      statuses.push((await deleteMe(request("DELETE", { password: WRONG }, `198.51.100.${i}`))).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    expect(state.users.has("u1")).toBe(true);
  });

  it("caps profile updates at 30 per 10 minutes per account", async () => {
    const { patchMe } = await routes();
    for (let i = 1; i <= 30; i++) {
      expect((await patchMe(request("PATCH", { bio: "hello" }, `198.51.100.${i}`))).status).toBe(200);
    }
    expect((await patchMe(request("PATCH", { bio: "hello" }, "198.51.100.31"))).status).toBe(429);
  });
});
