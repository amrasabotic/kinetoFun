import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { confirmCodeMatches, tvConfirmCode } from "./confirm-code";
import { CONFIRM_ALPHABET } from "./confirm-format";

const KEY = "test-key-test-key-test-key-test-key";
const hash = () => randomBytes(32).toString("hex");

describe("tvConfirmCode", () => {
  it("gives the same four letters for the same secret hash and key", () => {
    const h = hash();
    const code = tvConfirmCode(h, KEY);
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect([...code].every((ch) => CONFIRM_ALPHABET.includes(ch))).toBe(true);
    expect(code).not.toMatch(/[ILO]/);
    expect(tvConfirmCode(h, KEY)).toBe(code);
  });

  it("depends on the key", () => {
    const h = hash();
    const codes = new Set(Array.from({ length: 20 }, (_, i) => tvConfirmCode(h, `${KEY}-${i}`)));
    expect(codes.size).toBeGreaterThan(15);
  });

  it("spreads over the alphabet", () => {
    const codes = new Map<string, number>();
    const letters = new Map<string, number>();
    for (let i = 0; i < 3000; i += 1) {
      const code = tvConfirmCode(hash(), KEY);
      codes.set(code, (codes.get(code) ?? 0) + 1);
      for (const ch of code) letters.set(ch, (letters.get(ch) ?? 0) + 1);
    }
    expect(Math.max(...codes.values())).toBeLessThanOrEqual(5);
    // 12,000 letters over 23: about 522 each; a biased mapping lands far outside.
    expect(letters.size).toBe(CONFIRM_ALPHABET.length);
    for (const count of letters.values()) {
      expect(count).toBeGreaterThan(400);
      expect(count).toBeLessThan(650);
    }
  });

  it("keeps its derivation fixed", () => {
    expect(tvConfirmCode("00".repeat(32), KEY)).toBe("XZSH");
  });
});

describe("confirmCodeMatches", () => {
  it("ignores case and surrounding spaces", () => {
    const h = hash();
    const code = tvConfirmCode(h, KEY);
    expect(confirmCodeMatches(code, h, KEY)).toBe(true);
    expect(confirmCodeMatches(` ${code.toLowerCase()} `, h, KEY)).toBe(true);
  });

  it("refuses wrong letters, wrong lengths, other characters and anything but a string", () => {
    const h = hash();
    const code = tvConfirmCode(h, KEY);
    const wrong = [...code].map((ch) => (ch === "A" ? "B" : "A")).join("");
    // U+017F upper-cases to S; only plain letters count as typed letters.
    const lookalike = code.includes("S") ? code.replace("S", "ſ") : "ſ".repeat(4);
    for (const presented of [wrong, code.slice(0, 3), `${code}A`, "", "A B C", lookalike, null, undefined, 1234, [code], { code }]) {
      expect(confirmCodeMatches(presented, h, KEY)).toBe(false);
    }
  });
});
