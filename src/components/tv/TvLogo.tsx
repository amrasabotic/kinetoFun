import Image from "next/image";
import { cn } from "@/lib/utils";

const WIDTH = { tv: 240, phone: 150 } as const;

/**
 * The logo on a white plate. The wordmark is navy and only readable on a light
 * ground, and the square file is mostly empty above and below the artwork, so
 * the plate is cropped to the artwork's own shape.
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
    <span
      className={cn(
        "block bg-white shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)]",
        size === "tv" ? "rounded-[1.75rem] px-5 py-2" : "rounded-2xl px-3 py-1.5",
        className,
      )}
      style={{ width }}
    >
      <span className="relative block aspect-[2.3/1] overflow-hidden">
        {plain ? (
          // eslint-disable-next-line @next/next/no-img-element -- next/image would need the network to optimise it
          <img src="/logo.png" alt="KinetoFun" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <Image src="/logo.png" alt="KinetoFun" fill sizes={`${width}px`} loading="eager" className="object-cover" />
        )}
      </span>
    </span>
  );
}
