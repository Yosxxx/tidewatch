"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * The signed-in user (who may edit), or null for read-only visitors. Decided on the
 * server (JWT cookie, see lib/auth.ts) and passed down from the root layout.
 * This only shows/hides controls — the API routes enforce it independently.
 */
const UserCtx = createContext<string | null>(null);

export function OwnerProvider({ username, children }: { username: string | null; children: ReactNode }) {
  return <UserCtx.Provider value={username}>{children}</UserCtx.Provider>;
}

/** True when a signed-in user is viewing (they can edit). */
export function useOwner() {
  return useContext(UserCtx) !== null;
}

export function useUsername() {
  return useContext(UserCtx);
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

/** A visitor's own pop-up switch and muted wallets. Never sent to the server. */
export function useVisitorPrefs() {
  const [prefs, setPrefs] = useState<VisitorPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    setPrefs(readPrefs());
    const sync = () => setPrefs(readPrefs());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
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
    },
    [save],
  );
  return { prefs, setPopups, toggleMute };
}

/** Read prefs outside React (e.g. inside the activity poller). */
export function currentVisitorPrefs(): VisitorPrefs {
  return typeof window === "undefined" ? DEFAULT_PREFS : readPrefs();
}
