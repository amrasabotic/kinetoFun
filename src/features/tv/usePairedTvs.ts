"use client";

// The TVs connected to the signed-in account, for the list in Settings. Loaded
// once when the list mounts and again only when asked (Try again, Disconnect).

import { useCallback, useEffect, useState } from "react";
import type { PairedTv } from "@/lib/tv/pairings";

export type { PairedTv };

export interface UsePairedTvs {
  tvs: PairedTv[] | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
  /** Ends the pairing; resolves to the server's error message on failure. */
  disconnect: (id: string) => Promise<string | null>;
}

async function fetchPairedTvs(): Promise<PairedTv[]> {
  const res = await fetch("/api/tv/pairings", { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load your TVs.");
  const body = (await res.json()) as { pairings?: PairedTv[] };
  return body.pairings ?? [];
}

export function usePairedTvs(): UsePairedTvs {
  const [tvs, setTvs] = useState<PairedTv[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const settle = useCallback((req: Promise<PairedTv[]>, isActive: () => boolean = () => true) => {
    return req
      .then((list) => {
        if (isActive()) setTvs(list);
      })
      .catch(() => {
        if (isActive()) setFailed(true);
      })
      .finally(() => {
        if (isActive()) setLoading(false);
      });
  }, []);

  const reload = useCallback(() => {
    setLoading(true);
    setFailed(false);
    void settle(fetchPairedTvs());
  }, [settle]);

  useEffect(() => {
    let active = true;
    void settle(fetchPairedTvs(), () => active);
    return () => {
      active = false;
    };
  }, [settle]);

  const disconnect = useCallback(async (id: string): Promise<string | null> => {
    try {
      const res = await fetch(`/api/tv/pairings/${encodeURIComponent(id)}`, {
        method: "DELETE",
        cache: "no-store",
      });
      // 404: the TV was already disconnected, which is what was asked for.
      if (res.ok || res.status === 404) {
        setTvs((current) => current?.filter((tv) => tv.id !== id) ?? current);
        return null;
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return body.error ?? "Failed to disconnect the TV.";
    } catch {
      return "Failed to disconnect the TV.";
    }
  }, []);

  return { tvs, loading, failed, reload, disconnect };
}
