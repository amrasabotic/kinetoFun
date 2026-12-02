"use client";

// /tv/join/[code] — where the QR code lands. Mobile-first.
//
// This page adds NO authentication of its own. If the visitor isn't signed in
// it sends them to the existing /login or /signup with `?next=` pointing back
// here, and the existing flow returns them with a normal session cookie. The
// only new thing it does is one authenticated POST that attaches that account
// to the TV's pairing session.
//
// The phone does not need to stay open afterwards — the TV polls for itself.

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CircleCheckBig, LoaderCircle, Tv, TriangleAlert } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useSession } from "@/features/auth/session-context";
import type { TvSessionView } from "@/lib/tv/pairing";
import { useI18n } from "@/features/i18n/I18nProvider";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";
import { TvLogo } from "@/components/tv/TvLogo";

type Phase =
  | "checking"
  | "joinable"
  | "connecting"
  | "connected"
  | "expired"
  | "taken"
  | "error";


/** One solid surface for every state of the page. */
function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-card p-7 shadow-[0_24px_50px_-24px_rgba(26,46,116,0.45)]">
      {children}
    </div>
  );
}

function JoinContent() {
  const params = useParams<{ code: string }>();
  const code = (params?.code ?? "").toUpperCase();

  const { user, isAuthenticated, isLoading } = useSession();

  const [phase, setPhase] = useState<Phase>("checking");
  const [message, setMessage] = useState<string | null>(null);
  const { t, serverText } = useI18n();
  const j = t.tv.join;

  // Check the code is still usable before offering to connect. This call is
  // deliberately unauthenticated and returns the status only — never who, if
  // anyone, is already paired with this TV.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(`/api/tv/session/${encodeURIComponent(code)}`, {
          cache: "no-store",
        });
        if (cancelled) return;

        const body = (await response.json().catch(() => ({}))) as { status?: TvSessionView };
        const status = response.status === 404 ? "not_found" : body.status;

        if (status === "waiting") {
          setPhase("joinable");
        } else if (status === "authenticated" || status === "ready") {
          setPhase("taken");
        } else {
          setPhase("expired");
        }
      } catch {
        if (cancelled) return;
        setPhase("error");
        setMessage(j.unreachable);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, j]);

  const handleConnect = useCallback(async () => {
    setPhase("connecting");
    setMessage(null);
    try {
      const response = await fetch(`/api/tv/session/${encodeURIComponent(code)}/join`, {
        method: "POST",
        cache: "no-store",
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setPhase("connected");
        return;
      }
      if (response.status === 410 || response.status === 404) {
        setPhase("expired");
        return;
      }
      if (response.status === 409) {
        setPhase("taken");
        return;
      }
      setPhase("error");
      setMessage(body.error ? serverText(body.error) : j.connectFailed);
    } catch {
      setPhase("error");
      setMessage(j.unreachable);
    }
  }, [code, j, serverText]);

  const nextParam = `?next=${encodeURIComponent(`/tv/join/${code}`)}`;

  if (phase === "checking" || isLoading) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-4 py-8" role="status">
          <LoaderCircle className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">{j.checking}</p>
        </div>
      </Card>
    );
  }

  if (phase === "connected") {
    return (
      <Card>
        <div className="flex flex-col items-center gap-4 text-center">
          <CircleCheckBig className="h-14 w-14 text-primary" />
          <h1 className="font-display text-3xl">{j.connected}</h1>
          <p className="text-muted-foreground">{j.continueOnTv}</p>
          <p className="pt-2 text-muted-foreground">
            {j.safeToClose}
          </p>
        </div>
      </Card>
    );
  }

  if (phase === "expired") {
    return (
      <Card>
        <div className="flex flex-col items-center gap-4 text-center" role="alert">
          <TriangleAlert className="h-12 w-12 text-ticket-text" />
          <h1 className="font-display text-2xl">{j.expiredTitle}</h1>
          <p className="text-muted-foreground">{j.expired}</p>
        </div>
      </Card>
    );
  }

  if (phase === "taken") {
    return (
      <Card>
        <div className="flex flex-col items-center gap-4 text-center" role="alert">
          <Tv className="h-12 w-12 text-ticket-text" />
          <h1 className="font-display text-2xl">{j.takenTitle}</h1>
          <p className="text-muted-foreground">
            {j.taken}
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* In the screen corner, where the site's own sign-in pages put it. */}
      <LanguagePicker tone="light" className="fixed right-4 top-4 z-20 [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:text-sm" />
      <header className="flex flex-col items-center gap-4 text-center">
        <TvLogo size="phone" />
        <h1 className="font-display text-3xl">{j.title}</h1>
        <p className="text-muted-foreground">{j.subtitle}</p>
        <p className="font-mono text-xl font-bold tracking-[0.3em] text-foreground">{code}</p>
      </header>

      <Card>
        {isAuthenticated ? (
          <div className="space-y-5">
            <p className="text-center text-muted-foreground">
              {j.connectBefore}{" "}
              <span className="font-bold text-foreground">
                {user?.displayName ?? j.yourAccount}
              </span>{" "}
              {j.connectAfter}
            </p>
            <Button
              fullWidth
              size="lg"
              onClick={handleConnect}
              disabled={phase === "connecting"}
              className={phase === "connecting" ? "pointer-events-none opacity-60" : undefined}
            >
              {phase === "connecting" ? t.tv.welcome.connecting : j.connect}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-center text-muted-foreground">
              {j.signInPrompt}
            </p>
            <ButtonLink href={`/login${nextParam}`} fullWidth size="lg">
              {t.common.nav.logIn}
            </ButtonLink>
            <p className="text-center text-sm text-muted-foreground">{j.noAccount}</p>
            <ButtonLink href={`/signup${nextParam}`} fullWidth size="lg" variant="secondary" className="bg-secondary! backdrop-blur-none!">
              {t.auth.signup.submit}
            </ButtonLink>
          </div>
        )}

        {message && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-destructive"
          >
            {message}
          </p>
        )}
      </Card>

      <p className="text-center text-sm text-muted-foreground">
        {j.footer}
      </p>
    </div>
  );
}

export default function TvJoinPage() {
  return (
    <Suspense fallback={<div className="h-64" />}>
      <JoinContent />
    </Suspense>
  );
}
