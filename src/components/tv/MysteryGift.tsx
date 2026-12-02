import { cn } from "@/lib/utils";

/**
 * The mystery box, drawn in brand colours so it looks the same on every TV
 * (an emoji depends on the fonts the system happens to have).
 */
export function MysteryGift({ shaking, className }: { shaking: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden
      className={cn("shrink-0 drop-shadow-[0_24px_24px_rgba(26,46,116,0.3)]", shaking && "kf-box-shake", className)}
    >
      <path d="M160 26l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#F9B233" />
      <path d="M38 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#1AACE0" />
      <rect x="32" y="90" width="136" height="94" rx="14" fill="#F9B233" />
      <path d="M100 90h54a14 14 0 0 1 14 14v66a14 14 0 0 1-14 14h-54z" fill="#E3961C" />
      <rect x="22" y="66" width="156" height="34" rx="11" fill="#FFC44F" />
      <path d="M100 66h67a11 11 0 0 1 11 11v12a11 11 0 0 1-11 11h-67z" fill="#F2A928" />
      <rect x="88" y="66" width="24" height="118" fill="#F7267C" />
      <rect x="100" y="66" width="12" height="118" fill="#D9176A" />
      <ellipse cx="74" cy="50" rx="27" ry="15" transform="rotate(-28 74 50)" fill="#F7267C" />
      <ellipse cx="126" cy="50" rx="27" ry="15" transform="rotate(28 126 50)" fill="#D9176A" />
      <ellipse cx="78" cy="51" rx="11" ry="5" transform="rotate(-28 78 51)" fill="#A80E50" />
      <ellipse cx="122" cy="51" rx="11" ry="5" transform="rotate(28 122 51)" fill="#A80E50" />
      <circle cx="100" cy="62" r="12" fill="#F7267C" />
    </svg>
  );
}
