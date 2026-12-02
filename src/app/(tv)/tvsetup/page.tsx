"use client";

// /tvsetup — the screen the Raspberry Pi opens on boot.
//
// Creates a temporary pairing session, shows the QR + short code, and polls
// until a phone authenticates. Works unchanged in a desktop browser, which is
// how the TV is simulated during development.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoaderCircle, RefreshCw, TriangleAlert, WifiOff } from "lucide-react";
import { useTvSession } from "@/features/tv/useTvSession";
import { PairingQr } from "@/components/tv/PairingQr";
import { TvButton } from "@/components/tv/TvButton";
import { TvLogo } from "@/components/tv/TvLogo";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function TvSetup() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // A real Pi is configured with a stable key (?device=KF-TV-001). The hook
  // remembers the newest well-formed key, so pairing screens reached without
  // the query string (for example after disconnecting) still identify the
  // unit. Without any key, it generates and remembers a per-browser one so a
  // simulated TV behaves like a single device across reloads.
  const deviceKey = searchParams.get("device");

  const { session, status, reconnecting, error, secondsLeft, regenerate } =
    useTvSession({ deviceKey });

  // A phone completed authentication — move to the welcome screen, which
  // exchanges the TV's secret for its own session.
  useEffect(() => {
    if (status === "authenticated" || status === "ready") {
      router.replace("/tvsetup/getstarted");
    }
  }, [status, router]);

  const isPaired = status === "authenticated" || status === "ready";
  const { t, serverText } = useI18n();
  const w = t.tv.welcome;

  return (
    <div className="flex flex-col items-center gap-7 text-center">
      <LanguagePicker variant="tv" tone="dark" className="fixed right-10 top-10 z-20 [&_button]:min-w-0 [&_button]:px-8 [&_button]:py-4 [&_button]:text-2xl" />

      {/* Network trouble is a state, not a broken screen: the QR stays up and
          the hook keeps retrying behind this bar. It sits in the top corner,
          because a TV cannot scroll to anything pushed below the fold. */}
      {(error || reconnecting) && (
        <div
          className={cn(
            "fixed left-10 top-10 z-20 flex max-w-[44rem] items-center gap-5 rounded-3xl border-2 bg-card py-3 pl-7 pr-3 text-left text-2xl shadow-[0_16px_36px_-16px_rgba(0,0,0,0.9)]",
            error ? "border-destructive/45" : "border-accent/35",
          )}
          role={error ? "alert" : "status"}
        >
          {error ? (
            <>
              <TriangleAlert className="h-8 w-8 shrink-0 text-destructive" />
              <span className="min-w-0 flex-1 text-white/90">{serverText(error)}</span>
              <TvButton onClick={regenerate}>
                <RefreshCw className="h-6 w-6" />
                {t.common.actions.retry}
              </TvButton>
            </>
          ) : (
            <>
              <WifiOff className="h-8 w-8 shrink-0 text-accent" />
              <span className="py-3 pr-4 text-accent">{w.reconnecting}</span>
            </>
          )}
        </div>
      )}

      <header className="flex flex-col items-center gap-5">
        <TvLogo />
        <h1 className="font-display text-7xl leading-[1.05]">{w.title}</h1>
        <p className="max-w-3xl text-3xl text-white/75">{w.scan}</p>
      </header>

      {session && !isPaired ? (
        <div className="flex flex-col items-center gap-5">
          <PairingQr value={session.joinUrl} size={360} />

          <div className="flex items-baseline gap-5">
            <p className="text-2xl text-white/70">{w.code}</p>
            <p className="font-mono text-6xl font-bold tracking-[0.2em] text-accent">
              {session.pairingCode}
            </p>
          </div>

          <p className="text-2xl text-white/70" aria-live="polite">
            {secondsLeft > 0
              ? w.expires(formatCountdown(secondsLeft))
              : w.generating}
          </p>
        </div>
      ) : (
        <div
          className="flex h-[360px] w-[360px] flex-col items-center justify-center gap-6 rounded-[2rem] border-2 border-white/10 bg-card"
          role="status"
        >
          <LoaderCircle className="h-16 w-16 animate-spin text-primary" />
          <p className="text-2xl text-white/75">
            {isPaired ? w.connecting : w.preparing}
          </p>
        </div>
      )}
    </div>
  );
}

export default function TvSetupPage() {
  return (
    <Suspense fallback={<div className="h-[70vh]" />}>
      <TvSetup />
    </Suspense>
  );
}
