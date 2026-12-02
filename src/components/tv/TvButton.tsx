"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "danger" | "ticket";
type Size = "md" | "lg" | "xl" | "tall";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-primary-foreground shadow-[0_12px_28px_-10px_rgba(26,172,224,0.7)]",
  secondary: "border-2 border-white/15 bg-card text-foreground shadow-[0_10px_24px_-14px_rgba(0,0,0,0.9)]",
  danger: "bg-destructive text-destructive-foreground shadow-[0_12px_28px_-12px_rgba(247,38,124,0.7)]",
  ticket: "bg-ticket text-ticket-foreground shadow-[0_12px_28px_-12px_rgba(249,178,51,0.6)]",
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
