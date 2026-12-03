import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type SectionAccent = "primary" | "sky" | "green" | "zinc";

const ACCENT_CLASSES: Record<SectionAccent, { icon: string; bg: string }> = {
  primary: { icon: "text-primary",     bg: "bg-primary/10" },
  sky:     { icon: "text-sky-400",     bg: "bg-sky-500/10" },
  green:   { icon: "text-emerald-400", bg: "bg-emerald-500/10" },
  zinc:    { icon: "text-zinc-400",    bg: "bg-zinc-500/10" },
};

/** One titled card of the Settings page. */
export function Section({
  title,
  Icon,
  accent = "primary",
  children,
}: {
  title: string;
  Icon: LucideIcon;
  accent?: SectionAccent;
  children: React.ReactNode;
}) {
  const { icon, bg } = ACCENT_CLASSES[accent];
  return (
    <section className="rounded-2xl border border-border/40 bg-card p-6 shadow-sm">
      <div className="mb-5 flex items-center gap-3">
        <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg", bg)}>
          <Icon className={cn("h-4 w-4", icon)} />
        </div>
        <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/50">
          {title}
        </h2>
      </div>

      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Divider() {
  return <div className="h-px bg-border/30" />;
}
