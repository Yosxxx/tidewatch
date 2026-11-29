"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * The signed-in account, or null for visitors. Decided on the server (JWT cookie,
 * see lib/auth.ts) and passed down from the root layout. Only owners can edit;
 * members are greeted by name and otherwise see what visitors see.
 * This only shows/hides controls — the API routes enforce it independently.
 */
export type Account = { username: string; role: "owner" | "member"; muted: string[] };
const AccountCtx = createContext<Account | null>(null);

export function OwnerProvider({ account, children }: { account: Account | null; children: ReactNode }) {
  return <AccountCtx.Provider value={account}>{children}</AccountCtx.Provider>;
}

/** True when the site owner is viewing (they can edit). */
export function useOwner() {
  return useContext(AccountCtx)?.role === "owner";
}

/** The signed-in user's name (owner or member), or null. */
export function useUsername() {
  return useContext(AccountCtx)?.username ?? null;
}

// ---------- visitor pop-up preferences (stored only in this browser) ----------

export type VisitorPrefs = { popups: boolean; muted: string[] };

const LS_VISITOR = "tw:visitor";
const EVENT = "tw:visitor-changed";
const DEFAULT_PREFS: VisitorPrefs = { popups: true, muted: [] };

function readPrefs(): VisitorPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_VISITOR) || "null") as Partial<VisitorPrefs> | null;
    return { popups: raw?.popups ?? true, muted: Array.isArray(raw?.muted) ? raw.muted : [] };
  } catch {
    return DEFAULT_PREFS;
  }
}

/**
 * The viewer's own pop-up switch and muted wallets, kept in this browser.
 * Signed-in users' muted wallets are also saved to their account (so push follows them);
 * the account's list wins when the page loads.
 */
export function useVisitorPrefs() {
  const account = useContext(AccountCtx);
  const [prefs, setPrefs] = useState<VisitorPrefs>(DEFAULT_PREFS);
  const serverMuted = account ? JSON.stringify(account.muted) : null;
  useEffect(() => {
    if (serverMuted !== null) {
      const cur = readPrefs();
      if (JSON.stringify(cur.muted) !== serverMuted) {
        localStorage.setItem(LS_VISITOR, JSON.stringify({ ...cur, muted: JSON.parse(serverMuted) }));
        window.dispatchEvent(new Event(EVENT));
      }
    }
    setPrefs(readPrefs());
    const sync = () => setPrefs(readPrefs());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [serverMuted]);
  const save = useCallback((next: VisitorPrefs) => {
    localStorage.setItem(LS_VISITOR, JSON.stringify(next));
    setPrefs(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const setPopups = useCallback((popups: boolean) => save({ ...readPrefs(), popups }), [save]);
  const toggleMute = useCallback(
    (address: string) => {
      const cur = readPrefs();
      const muted = cur.muted.includes(address) ? cur.muted.filter((a) => a !== address) : [...cur.muted, address];
      save({ ...cur, muted });
      if (account) {
        fetch("/api/me/muted", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ muted }) }).catch(() => {});
      }
    },
    [save, account],
  );
  return { prefs, setPopups, toggleMute };
}

/** Read prefs outside React (e.g. inside the activity poller). */
export function currentVisitorPrefs(): VisitorPrefs {
  return typeof window === "undefined" ? DEFAULT_PREFS : readPrefs();
}
