import { CONFIRM_CODE_LENGTH } from "@/lib/tv/confirm-format";
import { cn } from "@/lib/utils";

/**
 * The letters the phone must type, one tile each, sized to be read across a
 * room. Placeholder tiles keep the layout still until the letters arrive.
 */
export function ConfirmLetters({ code, label }: { code: string | null; label: string }) {
  const letters = code ? [...code] : Array.from({ length: CONFIRM_CODE_LENGTH }, () => null);
  return (
    <div role="group" aria-label={label} className="flex gap-[clamp(0.5rem,1.3vh,0.9rem)]">
      {letters.map((letter, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "flex h-[clamp(3.25rem,8.5vh,6.25rem)] w-[clamp(2.75rem,7vh,5rem)] items-center justify-center rounded-2xl",
            letter
              ? "bg-card font-mono text-[clamp(2.25rem,5.6vh,4.25rem)] font-bold leading-none text-foreground shadow-[0_16px_32px_-16px_rgba(26,46,116,0.45)]"
              : "kf-skeleton",
          )}
        >
          {letter}
        </span>
      ))}
    </div>
  );
}
