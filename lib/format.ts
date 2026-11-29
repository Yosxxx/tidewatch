const MINUS = "−";

export function group(n: number, decimals: number): string {
  const [i, f] = Math.abs(n).toFixed(decimals).split(".");
  const withCommas = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (n < 0 ? MINUS : "") + withCommas + (f ? "." + f : "");
}

/** Compact USD: $31.49M, $315.8K, $940 */
export function usd(n: number, decimals = 2): string {
  const a = Math.abs(n);
  const sign = n < 0 ? MINUS : "";
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(decimals)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(decimals)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

export function signedUsd(n: number): string {
  return (n >= 0 ? "+" : "") + usd(n);
}

/** Price with sensible precision for its magnitude. */
export function price(n: number): string {
  const a = Math.abs(n);
  const d = a >= 10_000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return "$" + group(n, d);
}

export function size(n: number): string {
  const a = Math.abs(n);
  return group(a, a >= 1000 ? 0 : a >= 1 ? 2 : 4);
}

export function pct(fraction: number, decimals = 1, signed = true): string {
  const v = Math.abs(fraction * 100).toFixed(decimals) + "%";
  if (!signed) return v;
  return (fraction >= 0 ? "+" : MINUS) + v;
}

/** A wallet's display name: its custom name, or "0x469…f58a5" when it has none (plain text; UI uses <WalletName>). */
export function walletLabel(w: { name?: string; address: string }): string {
  return w.name?.trim() || shortAddress(w.address);
}

/** True when the wallet has a custom name (then the address is worth showing underneath it). */
export function hasCustomName(w: { name?: string }): boolean {
  return !!w.name?.trim();
}

/** "0x469…f58a5": 0x + first 3, then the last 5 characters (the ending is what people remember). */
export function shortAddress(a: string): string {
  return a.slice(0, 5) + "…" + a.slice(-5);
}

/** "BTC" for main-market coins, "META" for "xyz:META". */
export function coinLabel(coin: string): string {
  const i = coin.indexOf(":");
  return i === -1 ? coin : coin.slice(i + 1);
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function utcTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function utcDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// ---------- Viewer's local time (browser time zone) ----------
// Use these only in the browser (client components after mount): on the server they
// would use the server's time zone. components/local-time.tsx handles that switch.

const LOCAL_TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "20:45" in the viewer's time zone. */
export function localTime(ms: number): string {
  return LOCAL_TIME.format(ms);
}

/** Short zone name for the viewer, e.g. "WIB", "CET", "GMT+7". */
export function localZone(ms = Date.now()): string {
  return new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(ms).find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** "29 Nov" or "29 Nov 2026" in the viewer's time zone. */
export function localDate(ms: number, withYear = false): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }).format(ms);
}

/** Calendar day in the viewer's time zone (for "Today" / "Yesterday" grouping). */
export function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Offset a UTC timestamp so libraries that only render UTC (lightweight-charts) show local wall-clock time. */
export function toLocalWallClock(ms: number): number {
  return ms - new Date(ms).getTimezoneOffset() * 60_000;
}
