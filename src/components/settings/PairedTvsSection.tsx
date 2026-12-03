"use client";

// Settings: the TVs signed in to this account, each with a two-step Disconnect.
// A family that worries a TV or a sent link was misused ends it here.

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppWindow, RefreshCw, Tv } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useI18n } from "@/features/i18n/I18nProvider";
import { usePairedTvs, type PairedTv } from "@/features/tv/usePairedTvs";
import { cn } from "@/lib/utils";
import { Divider, Section } from "./SettingsSection";

export function PairedTvsSection() {
  const { t } = useI18n();
  const s = t.settings.tvs;
  const { tvs, loading, failed, reload, disconnect } = usePairedTvs();
  // Keyboard focus lands here when a disconnected row leaves the list.
  const listRef = useRef<HTMLDivElement>(null);
  const focusList = useCallback(() => listRef.current?.focus(), []);

  let body: React.ReactNode;
  if (loading) {
    body = <PairedTvsSkeleton label={t.common.actions.loading} />;
  } else if (failed || !tvs) {
    body = (
      <div className="flex items-center justify-between gap-4" role="alert">
        <p className="text-sm text-muted-foreground">{s.loadFailed}</p>
        <Button variant="secondary" size="sm" onClick={reload} className="shrink-0">
          <RefreshCw className="h-4 w-4" aria-hidden />
          {t.common.actions.retry}
        </Button>
      </div>
    );
  } else if (tvs.length === 0) {
    body = <p className="text-sm text-muted-foreground">{s.empty}</p>;
  } else {
    body = (
      <ul className="space-y-4">
        {tvs.map((tv, index) => (
          <li key={tv.id} className="space-y-4">
            {index > 0 && <Divider />}
            <PairedTvRow tv={tv} onDisconnect={disconnect} onRemoved={focusList} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Section title={s.title} Icon={Tv} accent="primary">
      <p className="text-sm text-muted-foreground">{s.hint}</p>
      <div ref={listRef} tabIndex={-1} className="outline-none">
        {body}
      </div>
    </Section>
  );
}

function PairedTvRow({
  tv,
  onDisconnect,
  onRemoved,
}: {
  tv: PairedTv;
  onDisconnect: (id: string) => Promise<string | null>;
  onRemoved: () => void;
}) {
  const { t, fmt, serverText } = useI18n();
  const s = t.settings.tvs;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  // Set when the confirm step closes without removing the row, so focus goes
  // back to the Disconnect button that opened it.
  const refocus = useRef(false);
  const name = tv.unit ? s.unit(tv.unit) : s.webBrowser;
  const Icon = tv.unit ? Tv : AppWindow;
  const disconnectId = `tv-disconnect-${tv.id}`;

  useEffect(() => {
    if (confirming || !refocus.current) return;
    refocus.current = false;
    document.getElementById(disconnectId)?.focus();
  }, [confirming, disconnectId]);

  function closeConfirm() {
    refocus.current = true;
    setConfirming(false);
  }

  async function handleDisconnect() {
    if (busy) return;
    setBusy(true);
    const error = await onDisconnect(tv.id);
    if (error) {
      toast.error(serverText(error));
      setBusy(false);
      closeConfirm();
      return;
    }
    // The row unmounts once the list drops it.
    toast.success(s.disconnected);
    onRemoved();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Icon className="h-5 w-5 text-primary" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold text-foreground">{name}</p>
            <p className="text-sm text-muted-foreground">{s.connected(fmt.dateTime(tv.connectedAt))}</p>
            {tv.lastSignInAt && (
              <p className="text-sm text-muted-foreground">{s.lastSignIn(fmt.dateTime(tv.lastSignInAt))}</p>
            )}
          </div>
        </div>
        {!confirming && (
          <Button
            id={disconnectId}
            variant="secondary"
            size="sm"
            className="shrink-0 self-end sm:self-auto"
            onClick={() => setConfirming(true)}
          >
            {s.disconnect}
          </Button>
        )}
      </div>

      {confirming && (
        <div
          className="space-y-3 sm:pl-14"
          role="group"
          aria-label={name}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) closeConfirm();
          }}
        >
          <p className="text-sm font-semibold text-foreground">{s.disconnectPrompt}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" autoFocus disabled={busy} onClick={closeConfirm}>
              {t.common.actions.cancel}
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              className={cn(busy && "pointer-events-none opacity-60")}
              onClick={handleDisconnect}
            >
              {busy ? s.disconnecting : s.disconnect}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PairedTvsSkeleton({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-4" role="status" aria-label={label}>
      <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-40 rounded-md" />
        <Skeleton className="h-3.5 w-56 max-w-full rounded-md" />
      </div>
      <Skeleton className="hidden h-10 w-28 shrink-0 rounded-xl sm:block" />
    </div>
  );
}
