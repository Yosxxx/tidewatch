import type { Account, Position } from "./types";

export const INFO_URL = "https://api.hyperliquid.xyz/info";
export const WS_URL = "wss://api.hyperliquid.xyz/ws";

// ---- Raw API shapes (only the fields we use) ----
export type RawFill = {
  coin: string;
  px: string;
  sz: string;
  side: "B" | "A";
  time: number;
  startPosition: string;
  dir: string;
  closedPnl: string;
  hash: string;
  oid: number;
  tid?: number;
};

export type RawOrder = {
  coin: string;
  side: "B" | "A";
  limitPx: string;
  sz: string;
  origSz?: string;
  oid: number;
  timestamp: number;
  orderType?: string; // "Limit", "Take Profit Market", "Stop Market", …
  reduceOnly?: boolean;
  isTrigger?: boolean;
  triggerPx?: string;
};

type RawClearinghouse = {
  marginSummary: { accountValue: string; totalNtlPos: string; totalMarginUsed: string };
  withdrawable: string;
  assetPositions: {
    position: {
      coin: string;
      szi: string;
      entryPx: string;
      positionValue: string;
      unrealizedPnl: string;
      returnOnEquity: string;
      liquidationPx: string | null;
      marginUsed: string;
      leverage: { type: "cross" | "isolated"; value: number };
    };
  }[];
  time: number;
};

// ---- Tiny in-memory cache so page renders and pollers don't hammer the API ----
// Hyperliquid allows ~1200 request-weight per minute per IP, and fill/order history costs
// extra weight per item returned. Responses are cached, concurrent identical requests share
// one fetch, and if a refresh fails (e.g. 429 rate limit) the last good answer is served.
type Entry = { good?: unknown; goodAt: number; pending?: Promise<unknown> };
const cache = new Map<string, Entry>();

async function info<T>(body: object, ttlMs: number): Promise<T> {
  const key = JSON.stringify(body);
  const entry = cache.get(key) ?? { goodAt: 0 };
  cache.set(key, entry);
  if (entry.good !== undefined && Date.now() - entry.goodAt < ttlMs) return entry.good as T;
  if (entry.pending) return entry.pending as Promise<T>;
  entry.pending = (async () => {
    try {
      const res = await fetch(INFO_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: key,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Hyperliquid ${res.status}${res.status === 429 ? " (rate limited)" : ""}`);
      const value = (await res.json()) as T;
      entry.good = value;
      entry.goodAt = Date.now();
      return value;
    } catch (err) {
      if (entry.good !== undefined) return entry.good as T; // stale beats an error
      throw err;
    } finally {
      entry.pending = undefined;
    }
  })();
  return entry.pending as Promise<T>;
}

/** Names of builder-deployed perp dexes (e.g. "xyz"). The main market is "". */
export async function getPerpDexs(): Promise<string[]> {
  const list = await info<({ name: string } | null)[]>({ type: "perpDexs" }, 60 * 60_000);
  return list.filter((d): d is { name: string } => !!d).map((d) => d.name);
}

const n = (s: string | null | undefined) => (s == null ? 0 : Number(s));

export async function getAccount(user: string, dex = ""): Promise<Account> {
  const body: Record<string, string> = { type: "clearinghouseState", user };
  if (dex) body.dex = dex;
  const raw = await info<RawClearinghouse>(body, 10_000);
  const positions: Position[] = raw.assetPositions.map(({ position: p }) => {
    const sz = n(p.szi);
    const value = n(p.positionValue);
    return {
      coin: p.coin,
      dex,
      size: sz,
      entryPx: n(p.entryPx),
      markPx: sz !== 0 ? value / Math.abs(sz) : 0,
      value,
      unrealizedPnl: n(p.unrealizedPnl),
      roe: n(p.returnOnEquity),
      leverage: p.leverage.value,
      marginMode: p.leverage.type,
      liquidationPx: p.liquidationPx == null ? null : n(p.liquidationPx),
      marginUsed: n(p.marginUsed),
    };
  });
  positions.sort((a, b) => b.value - a.value);
  return {
    dex,
    accountValue: n(raw.marginSummary.accountValue),
    notional: n(raw.marginSummary.totalNtlPos),
    marginUsed: n(raw.marginSummary.totalMarginUsed),
    withdrawable: n(raw.withdrawable),
    positions,
    time: raw.time,
  };
}

/**
 * The most recent fills (up to 2000), newest first. Includes builder-dex coins such as "xyz:MU".
 * (userFillsByTime returns the *oldest* 2000 in range, which drops recent activity for busy
 * wallets, so we use userFills and cache it for a minute: it's the heaviest request we make.)
 */
export async function getUserFills(user: string): Promise<RawFill[]> {
  return info<RawFill[]>({ type: "userFills", user, aggregateByTime: true }, 60_000);
}

export const CANDLE_INTERVALS = { "15m": 15 * 60_000, "1h": 3600_000, "4h": 4 * 3600_000, "1d": 86_400_000 } as const;
export type CandleInterval = keyof typeof CANDLE_INTERVALS;

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/** OHLC candles for a coin (main market or builder dex, e.g. "xyz:META"). Last ~400 bars. */
export async function getCandles(coin: string, interval: CandleInterval, bars = 400): Promise<Candle[]> {
  const step = CANDLE_INTERVALS[interval];
  // Round the window so the request (and its cache key) is stable within one bar.
  const endTime = Math.ceil(Date.now() / step) * step;
  const startTime = endTime - bars * step;
  const raw = await info<{ t: number; o: string; h: string; l: string; c: string; v: string }[]>(
    { type: "candleSnapshot", req: { coin, interval, startTime, endTime } },
    interval === "15m" ? 20_000 : 60_000,
  );
  return raw.map((k) => ({ time: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }));
}

export async function getOpenOrders(user: string, dex = ""): Promise<RawOrder[]> {
  const body: Record<string, string> = { type: "frontendOpenOrders", user };
  if (dex) body.dex = dex;
  return info<RawOrder[]>(body, 30_000);
}
