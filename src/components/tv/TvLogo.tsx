import Image from "next/image";
import { cn } from "@/lib/utils";

// The TV size follows the screen height, so a shorter screen keeps the pairing letters in view.
const WIDTH = { tv: "clamp(160px, 26vh, 300px)", phone: "170px" } as const;

/**
 * The logo, cropped to the artwork: the square file is mostly empty above and
 * below it, which made the logo look small and set it off-centre.
 *
 * `plain` renders an ordinary <img>, for the offline screen where the image
 * optimiser cannot be reached.
 */
export function TvLogo({
  size = "tv",
  plain = false,
  className,
}: {
  size?: keyof typeof WIDTH;
  plain?: boolean;
  className?: string;
}) {
  const width = WIDTH[size];
  return (
    <span className={cn("relative block aspect-[2.3/1] overflow-hidden", className)} style={{ width }}>
      {plain ? (
        // eslint-disable-next-line @next/next/no-img-element -- next/image would need the network to optimise it
        <img src="/logo.png" alt="KinetoFun" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Image src="/logo.png" alt="KinetoFun" fill sizes={size === "tv" ? "300px" : width} loading="eager" className="object-cover" />
      )}
    </span>
  );
}
