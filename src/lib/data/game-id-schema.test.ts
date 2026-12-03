import { describe, expect, it } from "vitest";
import { gameIdSchema } from "./game-schema";

describe("gameIdSchema", () => {
  it("accepts lowercase slugs up to 64 characters", () => {
    expect(gameIdSchema.parse("dino-runner")).toBe("dino-runner");
    expect(gameIdSchema.parse(" color-artist-gesture-quest ")).toBe("color-artist-gesture-quest");
    expect(gameIdSchema.safeParse("a".repeat(64)).success).toBe(true);
  });

  it("refuses anything else", () => {
    for (const bad of ["", "   ", "a".repeat(65), "Dino-Runner", "dino_runner", "../etc", "dino runner", 42, null, undefined]) {
      expect(gameIdSchema.safeParse(bad).success).toBe(false);
    }
  });
});
