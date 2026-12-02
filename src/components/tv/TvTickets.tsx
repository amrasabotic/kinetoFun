"use client";

import Link from "next/link";
import { Ticket } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";

/** Ticket balance that opens the shop: players come back to it after every round. */
export function TvTicketLink({ tickets }: { tickets: number }) {
  const { t, fmt } = useI18n();
  return (
    <Link
      href="/tvsetup/shop"
      data-focusable
      className="flex h-16 items-center gap-3 rounded-full bg-ticket pl-7 pr-2 text-2xl font-extrabold text-ticket-foreground shadow-[0_12px_28px_-12px_rgba(249,178,51,0.6)]"
    >
      <Ticket className="h-7 w-7" />
      <span className="font-display tabular-nums">{fmt.number(tickets)}</span>
      <span className="ml-2 flex h-12 items-center rounded-full bg-ticket-foreground/15 px-5">{t.tv.home.shop}</span>
    </Link>
  );
}

/** The balance inside the shop, where it is information rather than a way in. */
export function TvTicketBalance({ tickets }: { tickets: number }) {
  const { fmt } = useI18n();
  return (
    <p className="flex h-16 items-center gap-3 rounded-full bg-ticket px-7 text-3xl font-extrabold text-ticket-foreground">
      <Ticket className="h-8 w-8" />
      <span className="font-display tabular-nums">{fmt.number(tickets)}</span>
    </p>
  );
}
