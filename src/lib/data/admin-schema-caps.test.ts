import { describe, expect, it } from "vitest";
import { gameSchema } from "./game-schema";
import { categoryCreateSchema, categoryUpdateSchema } from "./category-schema";

const baseGame = {
  id: "space-run",
  title: "Space Run",
  category: "Action",
  players: "single",
};

const ok = (value: unknown) => gameSchema.safeParse({ ...baseGame, ...(value as object) }).success;

describe("gameSchema caps", () => {
  it("accepts a plain game", () => {
    expect(ok({})).toBe(true);
  });

  it.each([
    ["id", "a".repeat(64), "a".repeat(65)],
    ["title", "t".repeat(120), "t".repeat(121)],
    ["tagline", "t".repeat(160), "t".repeat(161)],
    ["description", "d".repeat(4000), "d".repeat(4001)],
    ["cover", "c".repeat(200), "c".repeat(201)],
    ["accent", "a".repeat(64), "a".repeat(65)],
    ["minPlayers", 100, 101],
    ["maxPlayers", 100, 101],
    ["durationMinutes", 600, 601],
  ])("%s accepts the cap and refuses one above", (field, atCap, aboveCap) => {
    expect(ok({ [field]: atCap })).toBe(true);
    expect(ok({ [field]: aboveCap })).toBe(false);
  });

  it.each(["coverImage", "thumbnail"])("%s is a bounded https URL", (field) => {
    const prefix = "https://cdn.example.com/";
    expect(ok({ [field]: "" })).toBe(true);
    expect(ok({ [field]: `${prefix}a.png` })).toBe(true);
    expect(ok({ [field]: `${prefix}${"a".repeat(2048 - prefix.length)}` })).toBe(true);
    expect(ok({ [field]: `${prefix}${"a".repeat(2049 - prefix.length)}` })).toBe(false);
    expect(ok({ [field]: "http://cdn.example.com/a.png" })).toBe(false);
    expect(ok({ [field]: "javascript:alert(1)" })).toBe(false);
  });
});

describe("category schema caps", () => {
  const base = { name: "Action", slug: "action" };

  it("limits slug length", () => {
    expect(categoryCreateSchema.safeParse({ ...base, slug: "a".repeat(80) }).success).toBe(true);
    expect(categoryCreateSchema.safeParse({ ...base, slug: "a".repeat(81) }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({ slug: "a".repeat(81) }).success).toBe(false);
  });

  it("limits icon length", () => {
    expect(categoryCreateSchema.safeParse({ ...base, icon: "i".repeat(64) }).success).toBe(true);
    expect(categoryCreateSchema.safeParse({ ...base, icon: "i".repeat(65) }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({ icon: "i".repeat(65) }).success).toBe(false);
  });

  it("accepts only empty or https images within the length cap", () => {
    const prefix = "https://cdn.example.com/";
    expect(categoryCreateSchema.safeParse({ ...base, image: "" }).success).toBe(true);
    expect(categoryCreateSchema.safeParse({ ...base, image: `${prefix}a.png` }).success).toBe(true);
    expect(
      categoryCreateSchema.safeParse({ ...base, image: `${prefix}${"a".repeat(2049 - prefix.length)}` })
        .success,
    ).toBe(false);
    expect(categoryCreateSchema.safeParse({ ...base, image: "http://cdn.example.com/a.png" }).success).toBe(
      false,
    );
    expect(categoryUpdateSchema.safeParse({ image: "http://cdn.example.com/a.png" }).success).toBe(false);
  });
});
