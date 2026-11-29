import { walletLabel } from "./format";
import { deliverEvents, pruneCooldowns, type Cooldowns, type Delivery } from "./alerts";
import { fillsToEvents, ordersToEvents } from "./events";
import { INFO_URL, type RawFill, type RawOrder } from "./hyperliquid";
import { getSettings, listWallets, readDoc, writeDoc } from "./store";
import type { Wallet, WhaleEvent } from "./types";

/**
 * The once-a-minute alternative to the WebSocket watcher: something (cron-job.org) calls
 * /api/cron/check every minute, this asks Hyperliquid what's new since last time, and pushes it.
 * What it has already seen is kept in the store ("poller" document), so a missed minute is caught next time.
 */

const QUIET_MS = 20_000; // a burst of fills is held until it's been quiet this long…
const MAX_HOLD_MS = 100_000; // …or this old (market makers never go quiet)
const FILLS_PAGE = 2000; // userFillsByTime returns at most this many (the oldest in range)
const MAX_OIDS = 5000;

type WalletState = {
  cursor: number; // time of the newest fill already handled
  oids: number[]; // resting orders already seen
  dexes: string[]; // builder markets this wallet has traded (their orders are checked too)
};
type PollerState = { wallets: Record<string, WalletState>; cooldowns: Cooldowns; runningSince?: number; lastRun?: number };

export type PollResult =
  | { skipped: string }
  | { checked: number; events: number; alerts: number; sent: number; errors: string[]; deliveries: Delivery[]; ms: number };

/** Direct, uncached request: the site's info() cache would hide new fills for up to a minute. */
async function post<T>(body: object): Promise<T> {
  const res = await fetch(INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
  return (await res.json()) as T;
}

async function openOrders(user: string, dexes: string[]): Promise<RawOrder[]> {
  const lists = await Promise.all(
    dexes.map((dex) => post<RawOrder[]>(dex ? { type: "frontendOpenOrders", user, dex } : { type: "frontendOpenOrders", user })),
  );
  return lists.flat();
}

async function checkWallet(w: Wallet, st: WalletState | undefined, windowMs: number, now: number) {
  if (!st) {
    // First time we see this wallet: remember where things stand, alert nothing (it's history).
    const orders = await openOrders(w.address, [""]);
    return { state: { cursor: now, oids: orders.map((o) => o.oid), dexes: [] } as WalletState, events: [] as WhaleEvent[] };
  }
  const events: WhaleEvent[] = [];
  const dexes = new Set(st.dexes);
  let cursor = st.cursor;

  const fills = await post<RawFill[]>({ type: "userFillsByTime", user: w.address, startTime: st.cursor + 1, aggregateByTime: true });
  if (fills.length) {
    const times = fills.map((f) => f.time);
    const newest = Math.max(...times);
    const oldest = Math.min(...times);
    const stillGoing = now - newest < QUIET_MS && now - oldest < MAX_HOLD_MS && fills.length < FILLS_PAGE;
    if (!stillGoing) {
      events.push(...fillsToEvents(w.address, fills, windowMs));
      cursor = newest;
      for (const f of fills) if (f.coin.includes(":")) dexes.add(f.coin.split(":")[0]);
    }
  }

  // Limit / trigger orders: alert on orders resting now that weren't resting last time.
  const orders = await openOrders(w.address, ["", ...dexes]);
  const known = new Set(st.oids);
  events.push(...ordersToEvents(w.address, orders.filter((o) => !known.has(o.oid)), windowMs));

  return { state: { cursor, oids: orders.map((o) => o.oid).slice(-MAX_OIDS), dexes: [...dexes] } as WalletState, events };
}

export async function runPoll(opts: { dry?: boolean } = {}): Promise<PollResult> {
  const started = Date.now();
  const state = await readDoc<PollerState>("poller", { wallets: {}, cooldowns: {} });
  if (state.runningSince && started - state.runningSince < 50_000) return { skipped: "Another check is still running." };
  if (!opts.dry) await writeDoc("poller", { ...state, runningSince: started });

  try {
    const [wallets, settings] = await Promise.all([listWallets(), getSettings()]);
    const windowMs = settings.groupWindowSec * 1000;
    const errors: string[] = [];
    const results = await Promise.all(
      wallets.map(async (w) => {
        try {
          return { w, ...(await checkWallet(w, state.wallets[w.address], windowMs, started)) };
        } catch (err) {
          errors.push(`${walletLabel(w)}: ${(err as Error).message}`);
          return { w, state: state.wallets[w.address], events: [] as WhaleEvent[] }; // try again next minute
        }
      }),
    );

    const cooldowns = pruneCooldowns(state.cooldowns ?? {}, started);
    const deliveries: Delivery[] = [];
    for (const r of results) deliveries.push(...(await deliverEvents(r.w, r.events, settings, cooldowns, { dry: opts.dry })));

    if (!opts.dry) {
      const wallets: Record<string, WalletState> = {};
      for (const r of results) if (r.state) wallets[r.w.address] = r.state;
      await writeDoc("poller", { wallets, cooldowns, lastRun: started } satisfies PollerState);
    }
    return {
      checked: wallets.length,
      events: deliveries.length,
      alerts: deliveries.filter((d) => d.alerted).length,
      sent: deliveries.reduce((n, d) => n + Math.max(d.sent, 0), 0),
      errors,
      deliveries,
      ms: Date.now() - started,
    };
  } catch (err) {
    if (!opts.dry) await writeDoc("poller", { ...state, runningSince: undefined });
    throw err;
  }
}
