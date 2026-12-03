"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useSession } from "@/features/auth/session-context";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { motion } from "motion/react";
import { User, Settings, ChevronDown, LogOut, Shield, Store } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";
import type { Messages } from "@/lib/i18n";

function navItems(t: Messages) {
  return [
    { href: "/", label: t.common.nav.home },
    { href: "/library", label: t.common.nav.games },
    { href: "/leaderboard", label: t.common.nav.leaderboard },
  ];
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

// ─── Profile dropdown ─────────────────────────────────────────────────────────

function ProfileDropdown({ user }: { user: NonNullable<ReturnType<typeof useSession>["user"]> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { logout } = useSession();
  const { t } = useI18n();

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    function handle(e: MouseEvent | KeyboardEvent) {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") setOpen(false);
        return;
      }
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("mousedown", handle);
      document.removeEventListener("keydown", handle);
    };
  }, [open]);

  const isSuperAdmin = user.role === "superadmin";
  const NAV_ITEMS = [
    { href: "/profile",  label: t.common.nav.profile,  Icon: User     },
    { href: "/shop",     label: t.common.nav.shop, Icon: Store  },
    { href: "/settings", label: t.common.nav.settings, Icon: Settings },
    ...(isSuperAdmin ? [{ href: "/superadmin/dashboard", label: t.common.nav.adminConsole, Icon: Shield }] : []),
  ];

  async function handleLogout() {
    setOpen(false);
    await logout();
    router.push("/");
  }

  return (
    <div ref={ref} className="relative hidden md:flex">
      {/* Trigger */}
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex items-center gap-2 rounded-full px-2 py-1 pr-3 text-sm font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1AACE0]/60",
          "text-[#1A2E74] hover:bg-[#1AACE0]/12",
          open && "bg-[#1AACE0]/12",
        )}
      >
        <Avatar user={user} size="sm" />
        <span className="hidden text-sm font-semibold text-[#1A2E74] lg:block">
          {user.displayName}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-[#1A2E74]/40 transition-transform duration-300",
            open && "rotate-180",
          )}
        />
      </button>

      {/* Dropdown panel */}
      <div
        className={cn(
          "absolute right-0 top-[calc(100%+10px)] z-50 w-52 overflow-hidden",
          "rounded-2xl border border-[#1AACE0]/20",
          // Solid, not glass: the panel sits inside the navbar pill, which already
          // has a backdrop-filter, so a nested blur never reaches the page and
          // a translucent panel becomes unreadable over cover images.
          "bg-white",
          "shadow-[0_16px_48px_rgba(26,46,116,0.28),0_0_0_1px_rgba(26,172,224,0.08)]",
          "transition-all duration-200 ease-out",
          open ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none -translate-y-1.5 scale-[0.97] opacity-0",
        )}
      >
        {/* User identity header */}
        <div className="border-b border-[#1AACE0]/10 px-4 py-3.5">
          <p className="truncate text-[13px] font-bold text-[#1A2E74]">{user.displayName}</p>
          <p className="truncate text-[11px] text-[#5B72A8]">{user.email ?? t.common.nav.signedIn}</p>
        </div>

        {/* Nav items */}
        <div className="px-1.5 py-1.5">
          {NAV_ITEMS.map(({ href, label, Icon }) => (
            <button
              key={href}
              type="button"
              onClick={() => { setOpen(false); router.push(href); }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#1A2E74]/75 transition-colors duration-150 hover:bg-[#1AACE0]/10 hover:text-[#1A2E74] focus:outline-none focus-visible:bg-[#1AACE0]/10"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#1AACE0]/70" />
              {label}
            </button>
          ))}
        </div>

        {/* Divider + sign-out */}
        <div className="border-t border-[#1AACE0]/10 px-1.5 pb-1.5 pt-1">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#F7267C]/80 transition-colors duration-150 hover:bg-[#F7267C]/10 hover:text-[#F7267C] focus:outline-none focus-visible:bg-[#F7267C]/10"
          >
            <LogOut className="h-4 w-4 shrink-0 text-[#F7267C]/60" />
            {t.common.nav.signOut}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── TopBar ───────────────────────────────────────────────────────────────────

export function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, logout } = useSession();
  const { t, fmt } = useI18n();
  const NAV = navItems(t);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close mobile menu on route change.
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setMobileOpen(false);
  }

  return (
    <>
      {/* ─── Floating pill navbar ─────────────────────────────────── */}
      <header
        className={cn(
          "fixed left-0 right-0 top-4 z-50 mx-auto px-4 transition-all duration-300",
          "max-w-5xl",
        )}
      >
        <div
          className={cn(
            "relative flex h-14 items-center gap-4 rounded-full border px-4 backdrop-blur-xl transition-all duration-300",
            scrolled
              ? "border-[#1A2E74]/20 bg-white/92 shadow-[0_8px_40px_rgba(26,46,116,0.32)]"
              : "border-[#1A2E74]/12 bg-white/82 shadow-[0_4px_24px_rgba(26,46,116,0.22)]",
          )}
        >
          {/* Glass top highlight */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />

          {/* Logo */}
          <Link
            href="/"
            data-focusable
            className="flex shrink-0 items-center rounded-full px-1 focus:outline-none"
          >
            <Image
              src="/logo.png"
              alt="KinetoFun"
              width={280}
              height={84}
              className="h-20 w-auto object-contain"
              priority
            />
          </Link>

          {/* Desktop nav — centred in the remaining space */}
          <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                data-focusable
                className={cn(
                  "relative rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200 focus:outline-none",
                  isActive(pathname, item.href)
                    ? "text-[#1A2E74]"
                    : "text-[#1A2E74]/85 hover:text-[#1A2E74] hover:[text-shadow:0_0_12px_rgba(26,172,224,0.6)]",
                )}
              >
                {isActive(pathname, item.href) && (
                  <motion.span
                    layoutId="nav-active-pill"
                    className="absolute inset-0 rounded-full bg-[#1AACE0]/20"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.35 }}
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </Link>
            ))}
          </nav>

          {/* Right cluster */}
          <div className="ml-auto flex items-center gap-2">
            <LanguagePicker className="hidden md:inline-flex" />
            {isAuthenticated && user ? (
              <>
                <Link
                  href="/shop"
                  data-focusable
                  title={t.common.nav.ticketsTitle}
                  className="flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-100/70 px-3 py-1.5 text-sm font-black tabular-nums text-amber-700 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
                >
                  <span aria-hidden>🎟️</span>
                  {fmt.number(user.tickets ?? 0)}
                  <span className="sr-only">{t.common.nav.tickets}</span>
                </Link>
                <ProfileDropdown user={user} />
              </>
            ) : (
              <>
                {/* Not prefetched: these links also render while a signed-in
                    session loads. Such a prefetch costs a session check, and
                    its cached redirect would turn the next /login visit into
                    the home page. */}
                <Link
                  href="/login"
                  prefetch={false}
                  data-focusable
                  className="hidden rounded-full px-4 py-2 text-sm font-medium text-[#1A2E74]/85 transition-all duration-200 hover:text-[#1A2E74] focus:outline-none md:block"
                >
                  {t.common.nav.logIn}
                </Link>
                <Link
                  href="/signup"
                  prefetch={false}
                  data-focusable

                  className="hidden h-10 items-center rounded-full px-5 text-sm font-black text-white transition hover:brightness-110 hover:scale-[1.02] active:scale-100 select-none focus:outline-none md:inline-flex"
                  style={{
                    background: "linear-gradient(135deg, #1AACE0 0%, #1A2E74 100%)",
                    boxShadow: "0 4px 16px rgba(26,172,224,0.35)",
                  }}
                >
                  {t.common.nav.getStarted}
                </Link>
              </>
            )}

            {/* Mobile menu toggle */}
            <button
              data-focusable
              aria-label={mobileOpen ? t.common.nav.closeMenu : t.common.nav.openMenu}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#1A2E74]/20 bg-[#1A2E74]/08 text-[#1A2E74]/70 transition-all duration-200 hover:bg-[#1A2E74]/15 hover:text-[#1A2E74] focus:outline-none md:hidden"
            >
              {/* Animated bars → X */}
              <span className="relative flex h-4 w-4 flex-col items-center justify-between">
                <span
                  className={cn(
                    "block h-px w-full rounded-full bg-current transition-all duration-300 origin-center",
                    mobileOpen ? "translate-y-[7px] rotate-45" : "",
                  )}
                />
                <span
                  className={cn(
                    "block h-px rounded-full bg-current transition-all duration-300",
                    mobileOpen ? "w-0 opacity-0" : "w-full opacity-100",
                  )}
                />
                <span
                  className={cn(
                    "block h-px w-full rounded-full bg-current transition-all duration-300 origin-center",
                    mobileOpen ? "-translate-y-[7px] -rotate-45" : "",
                  )}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* ─── Mobile full-screen menu ──────────────────────────────── */}
      {/* Backdrop */}
      <div
        aria-hidden
        onClick={() => setMobileOpen(false)}
        className={cn(
          "fixed inset-0 z-40 transition-all duration-500 md:hidden",
          mobileOpen
            ? "bg-black/60 backdrop-blur-md pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
      />

      {/* Slide-in panel */}
      <div
        className={cn(
          "fixed inset-x-4 top-20 z-40 overflow-hidden rounded-3xl border border-[#1A2E74]/10 shadow-[0_20px_60px_rgba(0,0,0,0.25)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] md:hidden",
          "bg-white/98 backdrop-blur-[24px]",
          mobileOpen
            ? "translate-y-0 opacity-100"
            : "-translate-y-4 opacity-0 pointer-events-none",
        )}
      >
        <nav className="flex flex-col px-4 py-6 gap-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              data-focusable
              className={cn(
                "flex items-center rounded-2xl px-5 py-3.5 text-base font-medium transition-all duration-200 focus:outline-none",
                isActive(pathname, item.href)
                  ? "bg-[#1AACE0]/20 text-[#1AACE0]"
                  : "text-[#1A2E74]/70 hover:bg-[#1A2E74]/08 hover:text-[#1A2E74]",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-[#1A2E74]/10 px-4 py-4">
          {isAuthenticated && user ? (
            <div className="flex flex-col gap-1">
              {/* Identity row */}
              <div className="flex items-center gap-3 px-5 py-3">
                <Avatar user={user} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#1A2E74]">{user.displayName}</p>
                  <p className="truncate text-[11px] text-[#5B72A8]">{user.email ?? t.common.nav.signedIn}</p>
                </div>
              </div>
              {/* Profile link */}
              <Link
                href="/profile"
                data-focusable
                className="flex items-center gap-3 rounded-2xl px-5 py-3 text-sm font-medium text-[#1A2E74]/70 transition-all duration-200 hover:bg-[#1A2E74]/08 hover:text-[#1A2E74] focus:outline-none"
              >
                <User className="h-4 w-4 text-[#1AACE0]/70" />
                {t.common.nav.profile}
              </Link>
              {/* Settings link */}
              <Link
                href="/settings"
                data-focusable
                className="flex items-center gap-3 rounded-2xl px-5 py-3 text-sm font-medium text-[#1A2E74]/70 transition-all duration-200 hover:bg-[#1A2E74]/08 hover:text-[#1A2E74] focus:outline-none"
              >
                <Settings className="h-4 w-4 text-[#1AACE0]/70" />
                {t.common.nav.settings}
              </Link>
              {/* Admin console link (superadmins only) */}
              {user.role === "superadmin" && (
                <Link
                  href="/superadmin/dashboard"
                  data-focusable
                  className="flex items-center gap-3 rounded-2xl px-5 py-3 text-sm font-medium text-[#1A2E74]/70 transition-all duration-200 hover:bg-[#1A2E74]/08 hover:text-[#1A2E74] focus:outline-none"
                >
                  <Shield className="h-4 w-4 text-[#1AACE0]/70" />
                  {t.common.nav.adminConsole}
                </Link>
              )}
              {/* Sign out */}
              <button
                type="button"
                onClick={async () => { setMobileOpen(false); await logout(); router.push("/"); }}
                className="flex items-center gap-3 rounded-2xl px-5 py-3 text-sm font-medium text-[#F7267C]/80 transition-all duration-200 hover:bg-[#F7267C]/10 hover:text-[#F7267C] focus:outline-none"
              >
                <LogOut className="h-4 w-4 text-[#F7267C]/60" />
                {t.common.nav.signOut}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {/* Not prefetched, as in the top bar: the closed panel stays in
                  the page, so these links render while a session loads. */}
              <Link
                href="/login"
                prefetch={false}
                data-focusable
                className="flex items-center justify-center rounded-2xl border border-[#1A2E74]/10 px-5 py-3 text-sm font-semibold text-[#1A2E74]/80 transition-all duration-200 hover:bg-[#1A2E74]/08 hover:text-[#1A2E74] focus:outline-none"
              >
                {t.common.nav.logIn}
              </Link>
              <ButtonLink href="/signup" prefetch={false} fullWidth className="rounded-2xl">
                {t.common.nav.getStarted}
              </ButtonLink>
            </div>
          )}
          <div className="mt-4 flex justify-center">
            <LanguagePicker />
          </div>
        </div>
      </div>

      {/* ─── Spacer so page content starts below the floating bar ─── */}
      <div className="h-[calc(3.5rem+1rem)]" aria-hidden />
    </>
  );
}
