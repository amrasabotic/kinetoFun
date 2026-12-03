import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncAchievements } from "./achievements.service";

// alphabet-zoo saves its unlocked ids at state.achievements under this key.
const KEY = "alphabet-zoo-progress";

function answer(body: object, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const credited = { newAchievements: [{ id: "first-round", title: "First Round", description: "", emoji: "" }], newBadges: [], ticketsEarned: 5, balance: 5 };
const deferred = { newAchievements: [], newBadges: [], ticketsEarned: 0, balance: 0, deferred: true };

describe("syncAchievements", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    const saved = new Map([[KEY, JSON.stringify({ state: { achievements: ["first-round"] } })]]);
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null } });
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps ids unsent while the server defers them, then sends them again", async () => {
    const sent = new Set<string>();
    fetchMock.mockResolvedValueOnce(answer(deferred));
    expect(await syncAchievements("alphabet-zoo", sent)).toBeNull();
    expect(sent.size).toBe(0);

    fetchMock.mockResolvedValueOnce(answer(credited));
    expect(await syncAchievements("alphabet-zoo", sent)).toEqual(credited);
    expect([...sent]).toEqual(["first-round"]);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).achievementIds).toEqual(["first-round"]);

    expect(await syncAchievements("alphabet-zoo", sent)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps ids unsent when the request is refused", async () => {
    const sent = new Set<string>();
    fetchMock.mockResolvedValueOnce(answer({ error: "Too many attempts. Please try again later." }, 429));
    expect(await syncAchievements("alphabet-zoo", sent)).toBeNull();
    expect(sent.size).toBe(0);
  });
});
