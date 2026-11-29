"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import type { ActivityItem } from "@/lib/data";
import { cooldownKey, ORDER_COOLDOWN_MS, pushMessage } from "@/lib/events";
import { timeAgo } from "@/lib/format";
import { WalletName } from "./address";
import type { Settings } from "@/lib/types";
import { currentVisitorPrefs, useOwner, useVisitorPrefs } from "./owner";
import { cn } from "./ui";

const POLL_MS = 30_000;
const TOAST_MS = 6_000; // desktop
const TOAST_MS_PHONE = 4_000; // phones: shorter, so pop-ups don't sit over the page
const MAX_TOASTS = 3;
const LS_TOASTED = "tw:toasted";
const LS_LAST_SEEN = "tw:lastSeen";
const LS_COOLDOWN = "tw:cooldown";

type Toast =
  | { key: string; kind: "event"; event: ActivityItem }
  | { key: string; kind: "message"; text: string; tone: "ok" | "error" };

type ActivityCtx = {
  events: ActivityItem[];
  unread: number;
  /** Events newer than this (ms) count as unread. */
  lastSeen: number;
  loaded: boolean;
  markAllRead: () => void;
  message: (text: string, tone?: "ok" | "error") => void;
  refresh: () => void;
};

const Ctx = createContext<ActivityCtx | null>(null);

export function useActivity() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useActivity must be used inside <ActivityProvider>");
  return ctx;
}

function readCooldown(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(LS_COOLDOWN) || "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(all).filter(([, t]) => Date.now() - t < ORDER_COOLDOWN_MS));
  } catch {
    return {};
  }
}

function readToasted(): Set<string> | null {
  try {
    const raw = localStorage.getItem(LS_TOASTED);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

/**
 * Polls recent whale activity, shows a toast for each new event that passes the
 * user's filters, and tracks the unread count for the bell.
 * Push notifications (when the app is closed) come from the watcher instead.
 */
export function ActivityProvider({ children }: { children: ReactNode }) {
  const [events, setEvents] = useState<ActivityItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastsOn = useRef(true);
  const owner = useOwner();
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const { prefs } = useVisitorPrefs();

  /**
   * Which events alert this viewer. Owner: their own per-wallet alert switches (notify).
   * Visitors: anything that passes the site's filters (notable), minus wallets they muted in this browser.
   */
  const alertsFor = useCallback(
    (e: ActivityItem, muted: string[]) => (ownerRef.current ? e.notify : e.notable && !muted.includes(e.address)),
    [],
  );

  const loadSettings = useCallback(async () => {
    try {
      const s = (await (await fetch("/api/settings", { cache: "no-store" })).json()) as Settings;
      toastsOn.current = s.channels.toast;
    } catch {}
  }, []);

  const poll = useCallback(async () => {
    let list: ActivityItem[];
    try {
      const res = await fetch("/api/activity?limit=60", { cache: "no-store" });
      if (!res.ok) return;
      list = await res.json();
    } catch {
      return;
    }
    setEvents(list);
    setLoaded(true);
    const toasted = readToasted();
    if (toasted === null) {
      // First visit: don't flood the screen with history.
      localStorage.setItem(LS_TOASTED, JSON.stringify(list.map((e) => e.id)));
      return;
    }
    const cooldown = readCooldown();
    const fresh = list
      .filter((e) => alertsFor(e, currentVisitorPrefs().muted) && !toasted.has(e.id) && Date.now() - e.time < 30 * 60_000)
      .filter((e) => {
        const key = cooldownKey(e);
        if (!key) return true;
        if (Date.now() - (cooldown[key] ?? 0) < ORDER_COOLDOWN_MS) return false;
        cooldown[key] = Date.now();
        return true;
      });
    localStorage.setItem(LS_COOLDOWN, JSON.stringify(cooldown));
    list.forEach((e) => toasted.add(e.id));
    localStorage.setItem(LS_TOASTED, JSON.stringify([...toasted].slice(-500)));
    const popupsOn = ownerRef.current ? toastsOn.current : currentVisitorPrefs().popups;
    if (fresh.length && popupsOn) {
      setToasts((t) =>
        [...fresh.slice(0, MAX_TOASTS).map((e): Toast => ({ key: e.id, kind: "event", event: e })), ...t].slice(0, MAX_TOASTS),
      );
    }
  }, [alertsFor]);

  useEffect(() => {
    const stored = Number(localStorage.getItem(LS_LAST_SEEN));
    setLastSeen(stored || Date.now() - 24 * 3600_000);
    loadSettings();
    poll();
    const id = setInterval(() => document.visibilityState === "visible" && poll(), POLL_MS);
    const onFocus = () => poll();
    const onSettings = () => loadSettings();
    window.addEventListener("focus", onFocus);
    window.addEventListener("tw:settings-changed", onSettings);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("tw:settings-changed", onSettings);
    };
  }, [poll, loadSettings]);

  const markAllRead = useCallback(() => {
    const now = Date.now();
    localStorage.setItem(LS_LAST_SEEN, String(now));
    setLastSeen(now);
  }, []);

  const message = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    setToasts((t) => [{ key: `m${Date.now()}${Math.random()}`, kind: "message" as const, text, tone }, ...t].slice(0, MAX_TOASTS));
  }, []);

  const dismiss = useCallback((key: string) => setToasts((t) => t.filter((x) => x.key !== key)), []);

  const value = useMemo<ActivityCtx>(
    () => ({
      events,
      loaded,
      unread: lastSeen ? events.filter((e) => alertsFor(e, prefs.muted) && e.time > lastSeen).length : 0,
      lastSeen,
      markAllRead,
      message,
      refresh: poll,
    }),
    [events, loaded, lastSeen, markAllRead, message, poll, alertsFor, prefs.muted],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* Pop-ups: top-right like a stream chat, at most MAX_TOASTS (3); newest at the bottom, older ones move up. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-auto right-3 top-[calc(72px+env(safe-area-inset-top))] z-[45] flex w-[min(320px,calc(100vw-24px))] flex-col gap-1.5 md:right-5 md:top-[84px] md:w-[340px]"
      >
        {[...toasts].reverse().map((t) => (
          <ToastCard key={t.key} toast={t} onDismiss={() => dismiss(t.key)} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const phone = window.matchMedia("(max-width: 767px)").matches;
    const id = setTimeout(onDismiss, phone ? TOAST_MS_PHONE : TOAST_MS);
    return () => clearTimeout(id);
  }, [paused, onDismiss]);

  // Compact, chat-like cards: small enough not to cover the page.
  const shell =
    "pointer-events-auto flex animate-toast-in items-center gap-2 rounded-xl border border-line bg-card px-3 py-1.5 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.7)] transition-colors md:items-start md:py-2";
  const close = (
    <button
      type="button"
      aria-label="Dismiss"
      onClick={(e) => {
        e.stopPropagation();
        onDismiss();
      }}
      className="-mr-1 shrink-0 rounded-md p-1 text-fg-3 hover:bg-muted hover:text-fg"
    >
      <X className="size-3.5" />
    </button>
  );

  if (toast.kind === "message") {
    const Icon = toast.tone === "ok" ? CheckCircle2 : AlertCircle;
    return (
      <div className={cn(shell, "items-center")} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <Icon className={cn("size-4 shrink-0", toast.tone === "ok" ? "text-long" : "text-short")} />
        <span className="flex-1 text-[13px] font-medium">{toast.text}</span>
        {close}
      </div>
    );
  }
  const e = toast.event;
  const { title, body } = pushMessage(e, e.walletName); // same signals as the push notifications
  const [wallet, line] = body.split("\n");
  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(shell, "cursor-pointer text-left hover:bg-hover")}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onClick={() => {
        onDismiss();
        router.push(`/wallets/${e.address}`);
      }}
      onKeyDown={(ev) => ev.key === "Enter" && router.push(`/wallets/${e.address}`)}
    >
      <div className="min-w-0 flex-1">
        {/* Phones: one line (signal · coin · whale). Desktop: plus a second line with the detail. */}
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-[13px] font-semibold">
            {title}
            <span className="font-normal text-fg-2 md:hidden"> · <WalletName name={wallet} address={e.address} /></span>
          </span>
          <span className="shrink-0 text-[11px] text-fg-3">{timeAgo(e.time)}</span>
        </div>
        <div className="hidden truncate text-xs text-fg-2 md:block">
          <WalletName name={wallet} address={e.address} className="text-fg" /> · {line}
        </div>
      </div>
      {close}
    </div>
  );
}
