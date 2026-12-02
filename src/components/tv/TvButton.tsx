"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "danger" | "ticket";
type Size = "md" | "lg" | "xl" | "tall";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-[linear-gradient(180deg,#1597cf_0%,#0b7db0_100%)] text-primary-foreground shadow-[0_14px_30px_-12px_rgba(11,125,176,0.75)]",
  secondary: "border-2 border-border bg-card text-foreground shadow-[0_12px_26px_-16px_rgba(26,46,116,0.45)]",
  danger: "bg-destructive text-destructive-foreground shadow-[0_14px_30px_-12px_rgba(219,20,104,0.6)]",
  ticket: "bg-ticket text-ticket-foreground shadow-[0_14px_30px_-12px_rgba(214,140,10,0.6)]",
};

// Hand targets: these heights are what a player can hold still over from the sofa.
const SIZES: Record<Size, string> = {
  md: "h-16 px-10 text-2xl gap-3",
  lg: "h-20 px-14 text-3xl gap-3",
  xl: "h-24 px-20 text-4xl gap-4",
  /** A secondary control beside an xl button: same height, quieter text. */
  tall: "h-24 px-10 text-3xl gap-3",
};

function classes(variant: Variant, size: Size, className?: string) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-full font-extrabold whitespace-nowrap transition select-none hover:brightness-110 disabled:pointer-events-none disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

interface TvButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

/** The pill button of the TV screens. Pressable controls are full pills; surfaces are rounded rectangles. */
export function TvButton({ variant = "primary", size = "md", className, type = "button", ...rest }: TvButtonProps) {
  return <button type={type} data-focusable className={classes(variant, size, className)} {...rest} />;
}

export function TvButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} data-focusable className={classes(variant, size, className)}>
      {children}
    </Link>
  );
}
