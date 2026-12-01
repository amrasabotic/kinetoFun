"use client";

import { usePathname } from "next/navigation";
import { TopBar } from "@/components/layout/TopBar";
import { AnnouncementBanner } from "@/components/layout/AnnouncementBanner";
import { Footer } from "@/components/layout/Footer";
import { WaveDivider } from "@/components/layout/WaveDivider";
import { useSession } from "@/features/auth/session-context";
import { cn } from "@/lib/utils";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { isAuthenticated } = useSession();
  // The logged-out marketing landing page (this exact route + auth state —
  // it renders at the same "/" URL as the signed-in dashboard) already ends
  // its own CTA section in a WaveDivider bleeding into the footer's color;
  // adding a second one here would show the page background poking back
  // through between the two. Every other page/state gets the shared one.
  const isLanding = pathname === "/" && !isAuthenticated;

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <AnnouncementBanner />
      {/* The landing page's sections paint full-width backgrounds and cap
          their own content at the same 1600px, so its <main> has no cap:
          a capped one leaves the page background showing at both sides on
          screens wider than the cap. */}
      <main className={cn("mx-auto w-full flex-1 px-6 py-8 sm:px-10", !isLanding && "max-w-[1600px]")}>
        {children}
      </main>
      {!isLanding && (
        // Dedicated strip (sized to the wave's own height) rather than
        // overlaying it on <main>'s padding, so it can never clip real page
        // content — it bleeds the footer's color up into the page background
        // the same way the homepage's section waves do.
        <div className="relative h-[44px] sm:h-[72px]">
          <WaveDivider color="#091440" />
        </div>
      )}
      <Footer />
    </div>
  );
}
