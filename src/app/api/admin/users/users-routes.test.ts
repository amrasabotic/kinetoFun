import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/types/auth";

// The superadmin user routes against stand-ins for the session and the
// database: the last-superadmin answer, TV pairings on promotion, and the
// masked emails an admin sees.
const state = vi.hoisted(() => ({
  admin: null as AuthUser | null,
  superadmin: null as AuthUser | null,
  roleError: null as Error | null,
  deleteError: null as Error | null,
  endedPairings: [] as string[],
}));

vi.mock("@/lib/auth/admin", () => ({
  getAdminUser: async () => state.admin,
  getSuperAdminUser: async () => state.superadmin,
}));
vi.mock("@/lib/data/admin-repository", async () => {
  const { LastSuperadminError } = await vi.importActual<typeof import("@/lib/data/last-superadmin")>(
    "@/lib/data/last-superadmin",
  );
  return {
    LastSuperadminError,
    listAllUsers: async () => [
      { id: "u1", email: "ada@example.com", name: "Ada", role: "user" },
      { id: "u2", email: "bo@example.org", name: "Bo", role: "admin" },
    ],
    updateUserRole: async (id: string, role: string) => {
      if (state.roleError) throw state.roleError;
      return { id, email: `${id}@example.com`, name: id, role, active: true };
    },
    setUserActive: async (id: string, active: boolean) => ({ id, email: `${id}@example.com`, role: "user", active }),
    deleteUser: async () => {
      if (state.deleteError) throw state.deleteError;
    },
  };
});
vi.mock("@/lib/data/tv-repository", () => ({
  endTvPairingsForUser: async (id: string) => {
    state.endedPairings.push(id);
  },
}));
vi.mock("@/lib/data/audit-repository", () => ({ recordAudit: async () => {} }));

const superadmin: AuthUser = { id: "s1", email: "root@example.com", name: "Root", role: "superadmin", createdAt: "" };
const admin: AuthUser = { id: "a1", email: "admin@example.com", name: "Admin", role: "admin", createdAt: "" };

async function routes() {
  vi.resetModules();
  const [list, one, errors] = await Promise.all([
    import("./route"),
    import("./[id]/route"),
    import("@/lib/data/admin-repository"),
  ]);
  return { list: list.GET, patch: one.PATCH, remove: one.DELETE, LastSuperadminError: errors.LastSuperadminError };
}

const patch = (id: string, body: unknown) =>
  [
    new Request(`http://localhost/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }) as never,
    { params: Promise.resolve({ id }) },
  ] as const;
const remove = (id: string) =>
  [new Request(`http://localhost/api/admin/users/${id}`, { method: "DELETE" }) as never, { params: Promise.resolve({ id }) }] as const;

beforeAll(async () => {
  await routes();
}, 30_000);

beforeEach(() => {
  state.admin = superadmin;
  state.superadmin = superadmin;
  state.roleError = null;
  state.deleteError = null;
  state.endedPairings = [];
});

describe("PATCH /api/admin/users/[id]", () => {
  it("ends the TV pairings of an account promoted to admin, and only then", async () => {
    const { patch: handler } = await routes();
    expect((await handler(...patch("u1", { role: "admin" }))).status).toBe(200);
    expect(state.endedPairings).toEqual(["u1"]);
    expect((await handler(...patch("u2", { role: "user" }))).status).toBe(200);
    expect(state.endedPairings).toEqual(["u1"]);
  });

  it("answers 409 when the change would remove the last superadmin", async () => {
    const { patch: handler, LastSuperadminError } = await routes();
    state.roleError = new LastSuperadminError();
    const res = await handler(...patch("s2", { role: "admin" }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("At least one active superadmin must remain.");
    expect(state.endedPairings).toEqual([]);
  });
});

describe("DELETE /api/admin/users/[id]", () => {
  it("answers 409 when the delete would remove the last superadmin", async () => {
    const { remove: handler, LastSuperadminError } = await routes();
    state.deleteError = new LastSuperadminError();
    expect((await handler(...remove("s2"))).status).toBe(409);
  });
});

describe("GET /api/admin/users", () => {
  it("masks emails for an admin and shows them to a superadmin", async () => {
    const { list } = await routes();
    state.admin = admin;
    const masked = (await (await list()).json()).users.map((u: { email: string }) => u.email);
    expect(masked).toEqual(["a***@example.com", "b***@example.org"]);

    state.admin = superadmin;
    const full = (await (await list()).json()).users.map((u: { email: string }) => u.email);
    expect(full).toEqual(["ada@example.com", "bo@example.org"]);
  });
});
