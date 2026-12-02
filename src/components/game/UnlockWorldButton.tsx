"use client";

import { useState } from "react";
import { Lock, Ticket } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/features/auth/session-context";
import { shopAction } from "@/features/rewards/useShop";
import { cn } from "@/lib/utils";
import { useI18n } from "@/features/i18n/I18nProvider";

/**
 * Unlock button for a locked secret world. Two taps (tap, then confirm) so a
 * child cannot spend tickets by accident.
 *
 * The `tv` variant is sized for hand control and reports a failure in large
 * text beside the button: a toast in the corner cannot be read from the sofa.
 * Success is left to `onUnlocked`, because the button goes away with the lock.
 */
export function UnlockWorldButton({
  gameId,
  title,
  cost,
  onUnlocked,
  variant = "web",
}: {
  gameId: string;
  title: string;
  cost: number;
  onUnlocked: () => void;
  variant?: "web" | "tv";
}) {
  const { user, refresh } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { t, serverText } = useI18n();
  const g = t.games;
  const tv = variant === "tv";
  const balance = user?.tickets ?? 0;
  const short = balance < cost;

  async function onClick() {
    if (!confirming) {
      setConfirming(true);
      setFailure(null);
      return;
    }
    setBusy(true);
    try {
      await shopAction("unlock-world", { gameId });
      if (!tv) toast.success(g.unlocked(title));
      await refresh();
      onUnlocked();
    } catch (err) {
      const message = err instanceof Error ? serverText(err.message) : g.unlockFailed;
      if (tv) setFailure(message);
      else toast.error(message);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (tv) {
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          data-focusable
          disabled={short || busy}
          onClick={onClick}
          className={cn(
            "inline-flex h-24 shrink-0 items-center justify-center gap-4 whitespace-nowrap rounded-full px-12 text-3xl font-extrabold transition disabled:cursor-not-allowed",
            short
              ? "bg-card text-muted-foreground shadow-[0_12px_26px_-16px_rgba(26,46,116,0.45)]"
              : confirming
                ? "bg-success text-success-foreground shadow-[0_14px_30px_-12px_rgba(46,139,42,0.6)]"
                : "bg-ticket text-ticket-foreground shadow-[0_14px_30px_-12px_rgba(214,140,10,0.6)]",
          )}
        >
          {busy ? (
            g.unlocking
          ) : confirming ? (
            g.tapToConfirm
          ) : (
            <>
              <Lock className="h-8 w-8" aria-hidden />
              {t.tv.game.unlockFor}
              <Ticket className="h-8 w-8" aria-hidden />
              <span className="font-display tabular-nums">{cost}</span>
            </>
          )}
        </button>
        {short && <p className="max-w-xl text-2xl text-muted-foreground">{g.needMore(cost - balance)}</p>}
        {failure && (
          <p role="alert" className="max-w-xl text-2xl font-bold text-destructive">
            {failure}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        data-focusable
        disabled={short || busy}
        onClick={onClick}
        className={cn(
          "inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-base font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed",
          short
            ? "bg-white/20 text-white/70"
            : confirming
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "bg-amber-400 text-amber-950 hover:bg-amber-300",
        )}
      >
        {busy ? g.unlocking : confirming ? g.tapToConfirm : g.unlockFor(cost)}
      </button>
      {short && (
        <p className="text-xs text-white/70">
          {g.needMore(cost - balance)}
        </p>
      )}
    </div>
  );
}
