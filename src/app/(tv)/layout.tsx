import type { Metadata } from "next";
import { HandInputProvider } from "@/features/hand-input/HandInputProvider";
import { TvBackdrop } from "@/components/tv/TvBackdrop";
import { OfflineGuard } from "./OfflineGuard";
import { getRequestMessages } from "@/lib/i18n/server";
import "@/features/tv/tv-theme.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getRequestMessages();
  return { title: t.common.meta.tvTitle, description: t.common.meta.tvDescription };
}

/**
 * Chrome-free shell for the screens the Raspberry Pi renders on a television.
 * No TopBar, no Footer, no site navigation: the TV has no pointer and is read
 * from several metres away, so everything here is deliberately oversized and
 * centred. Colours come from the scoped `.tv-shell` tokens; nothing about the
 * rest of the site changes.
 *
 * Every screen here is driven by hand: the webcam moves an on-screen cursor and
 * holding it over a button selects it (see features/hand-input).
 */
export default function TvLayout({ children }: { children: React.ReactNode }) {
  // overflow-clip, not hidden: a hidden box can still be scrolled.
  return (
    <div className="tv-shell relative flex min-h-screen flex-col items-center justify-center overflow-clip px-10 py-12 font-semibold">
      <TvBackdrop />
      <HandInputProvider>
        <main className="relative z-10 w-full">{children}</main>
      </HandInputProvider>
      <OfflineGuard />
    </div>
  );
}
