import { beforeEach, describe, expect, it, vi } from "vitest";

const queryOne = vi.fn();

vi.mock("@/lib/db/server", () => ({
  isDbConfigured: () => true,
  query: vi.fn(),
  queryOne: (...args: unknown[]) => queryOne(...args),
}));

import { PgUserRepository } from "./pg-user-repository";

describe("PgUserRepository.update", () => {
  beforeEach(() => {
    queryOne.mockReset();
    queryOne.mockResolvedValue({ id: "u1" });
  });

  it("writes the allowed profile columns", async () => {
    await new PgUserRepository().update("u1", {
      name: "Ada",
      username: "ada",
      bio: "Hi",
      avatar_color: "blue",
      large_text: true,
      reduce_motion: false,
    });
    const [sql, values] = queryOne.mock.calls[0];
    expect(sql).toBe(
      "UPDATE public.users SET name = $1, username = $2, bio = $3, avatar_color = $4, large_text = $5, reduce_motion = $6 WHERE id = $7 RETURNING *",
    );
    expect(values).toEqual(["Ada", "ada", "Hi", "blue", true, false, "u1"]);
  });

  it("refuses any other column name before running SQL", async () => {
    const repo = new PgUserRepository();
    await expect(
      repo.update("u1", { role: "superadmin" } as never),
    ).rejects.toThrow(/column not allowed/);
    await expect(
      repo.update("u1", { "name = 'x', role": "x" } as never),
    ).rejects.toThrow(/column not allowed/);
    expect(queryOne).not.toHaveBeenCalled();
  });
});
