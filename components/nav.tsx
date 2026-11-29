"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, LogOut, Menu, X } from "lucide-react";
import { localTime, localZone } from "@/lib/format";
import { useActivity } from "./activity";
import { logOut } from "./login-form";
import { useUsername } from "./owner";
import { buttonClass, cn } from "./ui";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/wallets", label: "Wallets" },
  { href: "/alerts", label: "Alerts" },
];

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect width="28" height="28" rx="8" className="fill-fg" />
      <path d="M6 16c2.2-2.4 4.4-2.4 6.6 0s4.4 2.4 6.6 0 2.2-1.6 2.8-1.6" className="stroke-bg" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M6 11c2.2-2.4 4.4-2.4 6.6 0s4.4 2.4 6.6 0" className="stroke-bg" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

/** Current time (shown in the viewer's time zone), refreshed every 30s to match the data refresh. */
function useUtcClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const iconButton =
  "relative inline-flex size-11 items-center justify-center rounded-xl border border-line transition-colors hover:bg-muted md:size-10 md:rounded-[10px]";

/** Header account area: Log in / Sign up for visitors, "Hello, name" + Log out when signed in. */
function useLogout() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async () => {
      setBusy(true);
      await logOut();
      router.refresh();
      setBusy(false);
    },
  };
}

export function Nav() {
  const path = usePathname();
  const username = useUsername();
  const logout = useLogout();
  const { unread } = useActivity();
  const [open, setOpen] = useState(false);
  const now = useUtcClock();
  useEffect(() => setOpen(false), [path]);

  return (
    // In the installed PWA the page draws under the iOS status bar, so pad by the top safe area.
    <header className="sticky top-0 z-40 border-b border-line-subtle bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md md:static md:border-0 md:bg-transparent md:backdrop-blur-0">
      <div className="mx-auto flex h-16 max-w-[1184px] items-center justify-between px-5 md:h-[72px] md:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg">
          <Logo size={26} />
          <span className="text-[17px] font-semibold tracking-[-0.01em]">Tidewatch</span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "rounded-[10px] px-3.5 py-2 text-sm transition-colors",
                isActive(path, l.href) ? "bg-muted text-fg" : "text-fg-2 hover:bg-muted/60 hover:text-fg",
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 md:gap-4">
          <span className="hidden items-center gap-2 text-xs text-fg-3 md:inline-flex" suppressHydrationWarning>
            <span className="size-[7px] rounded-full bg-long" />
            Live{now ? ` · ${localTime(now)} ${localZone(now)}` : ""}
          </span>
          <Link
            href="/alerts"
            aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
            className={cn(iconButton, path.startsWith("/alerts") && "bg-muted")}
          >
            <Bell className="size-5 md:size-[18px]" />
            {unread > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-short ring-2 ring-bg" />}
          </Link>
          <div className="hidden items-center gap-2 md:flex">
            {username ? (
              <>
                <span className="max-w-[180px] truncate text-sm text-fg-2">
                  Hello, <span className="font-medium text-fg">{username}</span>
                </span>
                <button type="button" onClick={logout.run} disabled={logout.busy} className={buttonClass("ghost", "sm")}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className={cn(buttonClass("ghost", "sm"), path === "/login" && "bg-muted")}>
                  Log in
                </Link>
                <Link href="/signup" className={buttonClass("primary", "sm")}>
                  Sign up
                </Link>
              </>
            )}
          </div>
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={cn(iconButton, "md:hidden")}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-line-subtle px-5 pb-4 pt-2 md:hidden">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "flex items-center justify-between rounded-xl px-3 py-3.5 text-base",
                isActive(path, l.href) ? "bg-muted text-fg" : "text-fg-2",
              )}
            >
              {l.label}
              {l.href === "/alerts" && unread > 0 && <span className="text-sm text-fg-3">{unread} new</span>}
            </Link>
          ))}
          <div className="mt-3 border-t border-line-subtle pt-4">
            {username ? (
              <div className="flex items-center justify-between gap-3 px-3">
                <span className="truncate text-base text-fg-2">
                  Hello, <span className="font-medium text-fg">{username}</span>
                </span>
                <button type="button" onClick={logout.run} disabled={logout.busy} className={buttonClass("secondary")}>
                  <LogOut className="size-4" />
                  Log out
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link href="/login" className={buttonClass("secondary")}>
                  Log in
                </Link>
                <Link href="/signup" className={buttonClass("primary")}>
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
