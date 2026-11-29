import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ActivityProvider } from "@/components/activity";
import { InstallPrompt } from "@/components/install-prompt";
import { Nav } from "@/components/nav";
import { OwnerProvider } from "@/components/owner";
import { OwnerLink } from "@/components/owner-link";
import { getSession } from "@/lib/auth";
import { ScrollThumb } from "@/components/scroll-thumb";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Tidewatch — Hyperliquid whale tracker", template: "%s · Tidewatch" },
  description: "Live futures positions of Hyperliquid whales, with alerts when they open, close or place limit orders.",
  applicationName: "Tidewatch",
  appleWebApp: { capable: true, title: "Tidewatch", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Signed-in user = valid JWT session cookie (lib/auth.ts). Visitors get a read-only site.
  const session = await getSession();
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh">
        <OwnerProvider username={session?.username ?? null}>
          <ActivityProvider>
            <Nav />
            <main className="mx-auto max-w-[1184px] px-5 md:px-8">{children}</main>
            <footer className="mx-auto flex max-w-[1184px] flex-col gap-1 px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-12 text-xs text-fg-3 md:flex-row md:justify-between md:px-8 md:pt-24">
              <span>Data from Hyperliquid&apos;s public API · updated every 30s</span>
              <span className="flex gap-3">
                <span>Not financial advice</span>
                <span aria-hidden>·</span>
                <OwnerLink />
              </span>
            </footer>
            <InstallPrompt />
          </ActivityProvider>
          <ScrollThumb />
        </OwnerProvider>
      </body>
    </html>
  );
}
