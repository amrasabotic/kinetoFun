// The letters a TV shows next to its QR code, which the phone must type to
// connect. They are not in the QR link, so a link sent to someone far from the
// TV cannot connect it alone. Nothing is stored: the letters are an HMAC of
// the session's secret hash, so the server recomputes them from the row.

import { createHmac, timingSafeEqual } from "node:crypto";
import { getAuthSecret } from "@/lib/auth/config";
import { CONFIRM_ALPHABET, CONFIRM_CODE_LENGTH } from "./confirm-format";

/** Bytes at or above this are skipped, so every letter is equally likely. */
const UNBIASED_LIMIT = Math.floor(256 / CONFIRM_ALPHABET.length) * CONFIRM_ALPHABET.length;

const TYPED_LETTERS = new RegExp(`^[A-Za-z]{${CONFIRM_CODE_LENGTH}}$`);

export function tvConfirmCode(secretHash: string, key: string = getAuthSecret()): string {
  let out = "";
  for (let block = 0; out.length < CONFIRM_CODE_LENGTH; block += 1) {
    const digest = createHmac("sha256", key)
      .update(`kinetofun:tv-confirm:${block}:${secretHash}`)
      .digest();
    for (const byte of digest) {
      if (byte >= UNBIASED_LIMIT) continue;
      out += CONFIRM_ALPHABET[byte % CONFIRM_ALPHABET.length];
      if (out.length === CONFIRM_CODE_LENGTH) break;
    }
  }
  return out;
}

/** Do the typed letters match? Case and surrounding spaces do not matter. */
export function confirmCodeMatches(
  presented: unknown,
  secretHash: string,
  key: string = getAuthSecret(),
): boolean {
  if (typeof presented !== "string") return false;
  const trimmed = presented.trim();
  if (!TYPED_LETTERS.test(trimmed)) return false;
  const typed = Buffer.from(trimmed.toUpperCase());
  const expected = Buffer.from(tvConfirmCode(secretHash, key));
  return typed.length === expected.length && timingSafeEqual(typed, expected);
}
