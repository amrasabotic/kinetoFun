import type { Metadata } from "next";
import { getRequestMessages } from "@/lib/i18n/server";
import { TvBackdrop } from "@/components/tv/TvBackdrop";
import "@/features/tv/tv-theme.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getRequestMessages();
  return { title: t.common.meta.joinTitle, description: t.common.meta.joinDescription };
}

/**
 * Mobile-first shell for /tv/join/[code]. This is the phone side of pairing, so
 * unlike the (tv) layout it is small-screen first and carries no TV framing.
 * It shares the TV's colours and backdrop, because the phone is held in the
 * same room as the screen it is connecting.
 */
export default function TvJoinLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tv-shell relative flex min-h-screen flex-col items-center justify-center px-5 py-10 font-medium">
      <TvBackdrop />
      <main className="relative z-10 w-full max-w-md">{children}</main>
    </div>
  );
}
