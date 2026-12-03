import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Which user check each route handler runs. A paired TV signs in with a
// player-only session: `getCurrentUser` and `getCurrentSession` accept it,
// `getAccountUser`, the admin checks and the page guards do not. A new route
// or handler fails this test until it is listed here, so every guard is
// chosen on purpose.

const GUARDS = [
  "getCurrentUser",
  "getCurrentSession",
  "getAccountUser",
  "getAdminUser",
  "getSuperAdminUser",
  "requireUser",
  "requireAdmin",
  "requireSuperAdmin",
] as const;
type Guard = (typeof GUARDS)[number];

type Expected =
  | "admin" // getAdminUser or getSuperAdminUser only
  | "player" // getCurrentUser only: a TV may call it
  | "session" // getCurrentSession only: any sign-in, told apart by scope
  | "account" // getAccountUser only: a TV may not call it
  | "shop" // no guard here; the user check runs inside handleShopPost
  | "none"; // no user check and no session read

/** A kind for every handler in the file, or one per exported handler. */
const ROUTES: Record<string, Expected | Record<string, Expected>> = {
  "app/api/admin/analytics/route.ts": "admin",
  "app/api/admin/audit-logs/route.ts": "admin",
  "app/api/admin/categories/route.ts": "admin",
  "app/api/admin/categories/reorder/route.ts": "admin",
  "app/api/admin/categories/[id]/route.ts": "admin",
  "app/api/admin/games/route.ts": "admin",
  "app/api/admin/games/[id]/route.ts": "admin",
  "app/api/admin/games/bulk/route.ts": "admin",
  "app/api/admin/games/[id]/analytics/route.ts": "admin",
  "app/api/admin/games/[id]/secret-world/route.ts": "admin",
  "app/api/admin/games/[id]/tv-ready/route.ts": "admin",
  "app/api/admin/games/upload-cover/route.ts": "admin",
  "app/api/admin/scores/route.ts": "admin",
  "app/api/admin/scores/[id]/route.ts": "admin",
  "app/api/admin/settings/route.ts": "admin",
  "app/api/admin/subscriptions/route.ts": "admin",
  "app/api/admin/subscriptions/[id]/route.ts": "admin",
  "app/api/admin/users/route.ts": "admin",
  "app/api/admin/users/[id]/route.ts": "admin",
  "app/api/admin/users/[id]/rewards/route.ts": "admin",

  "app/api/achievements/route.ts": "player",
  "app/api/favorites/route.ts": "player",
  "app/api/favorites/[gameId]/route.ts": "player",
  "app/api/games/[id]/rating/route.ts": "player",
  "app/api/profile/stats/route.ts": "player",
  "app/api/rewards/route.ts": "player",
  "app/api/scores/route.ts": "player",
  "app/api/sessions/route.ts": "player",
  "app/api/sessions/[id]/route.ts": "player",
  "app/api/sessions/recent/route.ts": "player",
  "app/api/shop/route.ts": "player",
  "lib/rewards/shop-route.ts": "player",
  // Judges the cookie in any scope, so a TV's valid sign-in is never cleared.
  "app/api/auth/session-reset/route.ts": "player",

  "app/api/auth/me/route.ts": { GET: "session", PATCH: "account", DELETE: "account" },

  "app/api/auth/logout-all/route.ts": "account",
  "app/api/tv/session/[code]/join/route.ts": "account",
  "app/api/tv/session/[code]/leave/route.ts": "account",
  "app/api/tv/pairings/route.ts": "account",
  "app/api/tv/pairings/[id]/route.ts": "account",

  "app/api/shop/buy/route.ts": "shop",
  "app/api/shop/equip/route.ts": "shop",
  "app/api/shop/mystery-box/route.ts": "shop",
  "app/api/shop/unlock-world/route.ts": "shop",

  "app/api/auth/forgot-password/route.ts": "none",
  "app/api/auth/login/route.ts": "none",
  "app/api/auth/logout/route.ts": "none",
  "app/api/auth/register/route.ts": "none",
  "app/api/auth/reset-password/route.ts": "none",
  "app/api/categories/route.ts": "none",
  "app/api/games/route.ts": "none",
  "app/api/games/[id]/route.ts": "none",
  "app/api/leaderboard/route.ts": "none",
  "app/api/settings/route.ts": "none",
  // The TV's own routes: the TV secret is the credential.
  "app/api/tv/session/route.ts": "none",
  "app/api/tv/session/[code]/route.ts": "none",
  "app/api/tv/session/[code]/claim/route.ts": "none",
};

const SRC = fileURLToPath(new URL("../..", import.meta.url));
const GUARD_CALL = new RegExp(`\\b(${GUARDS.join("|")})\\(`, "g");
const ALIASED_GUARD = new RegExp(`\\b(${GUARDS.join("|")})\\s+as\\s+\\w+`);
const HANDLER = /^export\s+(?:async\s+)?function\s+(\w+)/gm;

/** Every route file under src/app, whatever its extension. */
function routeFiles(): string[] {
  return readdirSync(join(SRC, "app"), { recursive: true })
    .map((entry) => String(entry).split(sep).join("/"))
    .filter((entry) => /(^|\/)route\.(ts|tsx|js|mjs)$/.test(entry))
    .map((entry) => `app/${entry}`);
}

function withoutComments(file: string): string {
  return readFileSync(join(SRC, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/.*$/gm, "");
}

/** The code of each exported handler; "(module)" is everything before the first. */
function handlers(file: string): Map<string, string> {
  const code = withoutComments(file);
  const starts = [...code.matchAll(HANDLER)].map((m) => ({ name: m[1], index: m.index ?? 0 }));
  const parts = new Map<string, string>([["(module)", code.slice(0, starts[0]?.index ?? code.length)]]);
  starts.forEach((start, i) => parts.set(start.name, code.slice(start.index, starts[i + 1]?.index ?? code.length)));
  return parts;
}

function guardsIn(code: string): Set<Guard> {
  return new Set([...code.matchAll(GUARD_CALL)].map((match) => match[1] as Guard));
}

function satisfies(code: string, expected: Expected): boolean {
  const found = guardsIn(code);
  const only = (guard: Guard) => found.size === 1 && found.has(guard);
  switch (expected) {
    case "admin":
      return found.size > 0 && [...found].every((g) => g === "getAdminUser" || g === "getSuperAdminUser");
    case "player":
      return only("getCurrentUser");
    case "session":
      return only("getCurrentSession");
    case "account":
      return only("getAccountUser");
    case "shop":
      return found.size === 0 && /\bhandleShopPost\(/.test(code);
    case "none":
      return found.size === 0 && !/\bgetSessionPayload\(/.test(code);
  }
}

describe("API route guards", () => {
  it("lists every route file, and only existing ones", () => {
    const listed = Object.keys(ROUTES).filter((file) => file.startsWith("app/"));
    expect(routeFiles().sort()).toEqual(listed.sort());
  });

  it("runs the user check each handler is listed with", () => {
    const wrong: string[] = [];
    for (const [file, expected] of Object.entries(ROUTES)) {
      for (const [name, code] of handlers(file)) {
        if (name === "(module)") continue;
        const kind = typeof expected === "string" ? expected : expected[name];
        if (!kind) wrong.push(`${file} ${name}: not listed`);
        else if (!satisfies(code, kind)) {
          wrong.push(`${file} ${name}: expected ${kind}, found ${[...guardsIn(code)].join(", ") || "none"}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("calls guards only inside handlers, and never under another name", () => {
    const wrong = Object.keys(ROUTES).filter((file) => {
      const outside = handlers(file).get("(module)") ?? "";
      return guardsIn(outside).size > 0 || ALIASED_GUARD.test(withoutComments(file));
    });
    expect(wrong).toEqual([]);
  });
});
