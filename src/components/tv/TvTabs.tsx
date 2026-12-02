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
                ? "bg-primary text-primary-foreground shadow-[0_10px_24px_-12px_rgba(26,172,224,0.8)]"
                : "bg-white/[0.07] text-white/80 hover:bg-white/[0.12]",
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
