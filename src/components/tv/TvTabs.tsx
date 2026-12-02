"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TvTab {
  id: string;
  label: string;
  icon?: LucideIcon;
}

/** A row of pill tabs, each one a hand target. */
export function TvTabs({
  tabs,
  activeId,
  label,
  onSelect,
}: {
  tabs: TvTab[];
  activeId: string;
  label: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav className="flex flex-wrap gap-4" aria-label={label}>
      {tabs.map(({ id, label: text, icon: Icon }) => {
        const active = id === activeId;
        return (
          <button
            key={id}
            type="button"
            data-focusable
            aria-pressed={active}
            onClick={() => onSelect(id)}
            className={cn(
              "flex h-16 items-center gap-3 rounded-full px-8 text-2xl font-bold transition",
              active
                ? "bg-[linear-gradient(180deg,#1597cf_0%,#0b7db0_100%)] text-primary-foreground shadow-[0_12px_26px_-12px_rgba(11,125,176,0.75)]"
                : "bg-card text-foreground/80 shadow-[0_10px_22px_-16px_rgba(26,46,116,0.5)] hover:text-foreground",
            )}
          >
            {Icon && <Icon className="h-7 w-7" aria-hidden />}
            {text}
          </button>
        );
      })}
    </nav>
  );
}
