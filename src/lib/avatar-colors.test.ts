import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, avatarColorFor, isAvatarColor, resolveAvatarColor } from "./avatar-colors";

describe("avatar colours", () => {
  it("gives a player the same palette colour every time", () => {
    const id = "6f1c2a9e-0000-4000-8000-000000000001";
    expect(avatarColorFor(id)).toBe(avatarColorFor(id));
    expect(AVATAR_COLORS).toContain(avatarColorFor(id));
  });

  it("replaces the retired purple gradients with the player's palette colour", () => {
    const id = "player-1";
    expect(resolveAvatarColor(id, "from-fuchsia-500 to-purple-600")).toBe(avatarColorFor(id));
    expect(resolveAvatarColor(id, "from-purple-500 to-pink-500")).toBe(avatarColorFor(id));
    expect(resolveAvatarColor(id, null)).toBe(avatarColorFor(id));
    expect(resolveAvatarColor(id, "")).toBe(avatarColorFor(id));
  });

  it("keeps a colour the player picked", () => {
    expect(resolveAvatarColor("player-1", AVATAR_COLORS[3])).toBe(AVATAR_COLORS[3]);
  });

  it("no palette colour is purple", () => {
    for (const color of AVATAR_COLORS) expect(color).not.toMatch(/purple|violet|fuchsia|indigo/);
  });

  it("accepts only palette values from a profile update", () => {
    expect(isAvatarColor(AVATAR_COLORS[0])).toBe(true);
    expect(isAvatarColor("from-fuchsia-500 to-purple-600")).toBe(false);
    expect(isAvatarColor('x" onmouseover="alert(1)')).toBe(false);
  });
});
