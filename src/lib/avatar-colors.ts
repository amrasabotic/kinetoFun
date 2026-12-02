// Brand gradients a player can pick for their avatar. Kept as literal class
// strings so Tailwind generates them.
export const AVATAR_COLORS = [
  "from-[#1AACE0] to-[#1A2E74]",
  "from-[#5ABB47] to-[#1A2E74]",
  "from-[#F9B233] to-[#F7267C]",
  "from-[#F7267C] to-[#1A2E74]",
  "from-[#1AACE0] to-[#5ABB47]",
  "from-[#F9B233] to-[#1AACE0]",
] as const;

/** A stable colour for a player who has not picked one, so they keep it everywhere. */
export function avatarColorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// Purple gradients from before the brand palette: the database column default
// and a retired picker option. They count as "not picked" so no player shows them.
const RETIRED = new Set(["from-fuchsia-500 to-purple-600", "from-purple-500 to-pink-500"]);

export function isAvatarColor(value: string): boolean {
  return (AVATAR_COLORS as readonly string[]).includes(value);
}

/** The colour to show for a stored value, falling back to the player's stable brand colour. */
export function resolveAvatarColor(id: string, stored: string | null | undefined): string {
  return stored && !RETIRED.has(stored) ? stored : avatarColorFor(id);
}
