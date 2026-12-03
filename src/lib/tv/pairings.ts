// Shared parts of the pairings routes behind the "TVs" list in Settings.

import type { NextResponse } from "next/server";
import { ANONYMOUS_DEVICE_KEY_PREFIX, WEB_DEVICE_KEY_PREFIX } from "./device-key-format";
import { TV_LIMITS } from "./limits";
import { limited } from "./request";
import type { TvPairingRow } from "@/lib/data/tv-repository";

/** A connected TV as the account's owner sees it. */
export interface PairedTv {
  id: string;
  connectedAt: string;
  lastSignInAt: string | null;
  /** The unit's own key (KF-TV-001), or null for a browser standing in for a TV. */
  unit: string | null;
}

export function pairingsGate(userId: string): NextResponse | null {
  return limited(`tv-pairings:user:${userId}`, TV_LIMITS.pairingsUser);
}

export function toPairedTv(row: TvPairingRow): PairedTv {
  const key = row.device_key;
  const generated =
    !key || key.startsWith(ANONYMOUS_DEVICE_KEY_PREFIX) || key.startsWith(WEB_DEVICE_KEY_PREFIX);
  return {
    id: row.id,
    connectedAt: row.authenticated_at,
    lastSignInAt: row.last_seen_at,
    unit: generated ? null : key,
  };
}
