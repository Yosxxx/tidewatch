/**
 * Tidewatch watcher — a long-running process that follows each tracked wallet on
 * Hyperliquid's WebSocket and sends Web Push notifications when a whale opens,
 * closes or resizes a position, or places limit / TP-SL orders.
 *
 *   npm run watcher            send pushes (needs VAPID keys in .env.local)
 *   npm run watcher -- --dry   only print the alerts it would send
 *
 * Run it on any always-on machine: next to the Next.js server (sharing data/), or anywhere with the same DATABASE_URL.
 * Serverless functions can't hold a WebSocket open, so this can't live inside Next.js on Vercel.
 */
import { existsSync, readFileSync } from "node:fs";
import { cooldownKey, describe, EVENT_LABEL, fillsToEvents, ORDER_COOLDOWN_MS, ordersToEvents, shouldNotify } from "../lib/events";
import { INFO_URL, WS_URL, type RawFill, type RawOrder } from "../lib/hyperliquid";
import { pushConfigured, sendPush, wantsAlert } from "../lib/push";
import { getSettings, listUsers, listWallets, type User } from "../lib/store";
import type { Wallet, WhaleEvent } from "../lib/types";

// ---- env (.env.local, then .env) ----
for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const DRY = process.argv.includes("--dry");
const QUIET_MS = 15_000; // flush a burst once no new fills arrive for this long…
const MAX_HOLD_MS = 60_000; // …or once it is this old (market makers never go quiet)
const PING_MS = 30_000;
const WALLET_RELOAD_MS = 30_000;
const STARTED = Date.now();

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

type WsMessage =
  | { channel: "userFills"; data: { isSnapshot?: boolean; user: string; fills: RawFill[] } }
  | { channel: "orderUpdates"; data: { order: RawOrder; status: string; statusTimestamp: number }[] }
  | { channel: string; data: unknown };

/** One connection per wallet: orderUpdates messages don't say which user they belong to. */
class WalletStream {
  private ws?: WebSocket;
  private ping?: ReturnType<typeof setInterval>;
  private retry = 1000;
  private closed = false;
  private fills: RawFill[] = [];
  private orders: RawOrder[] = [];
  private lastArrival = 0;
  private firstArrival = 0;
  private seenOids = new Set<number>();

  private arrived() {
    const now = Date.now();
    if (!this.firstArrival) this.firstArrival = now;
    this.lastArrival = now;
  }

  constructor(public wallet: Wallet) {
    this.connect();
  }

  private connect() {
    if (this.closed) return;
    const ws = new WebSocket(WS_URL);
    this.ws = ws;
    ws.addEventListener("open", () => {
      this.retry = 1000;
      for (const type of ["userFills", "orderUpdates"]) {
        ws.send(JSON.stringify({ method: "subscribe", subscription: { type, user: this.wallet.address } }));
      }
      this.ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ method: "ping" })), PING_MS);
      log(`[${this.wallet.name}] connected`);
    });
    ws.addEventListener("message", (ev) => this.onMessage(String(ev.data)));
    ws.addEventListener("close", () => {
      clearInterval(this.ping);
      if (this.closed) return;
      log(`[${this.wallet.name}] disconnected, retrying in ${this.retry / 1000}s`);
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 30_000);
    });
    ws.addEventListener("error", () => ws.close());
  }

  private onMessage(raw: string) {
    let msg: WsMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.channel === "userFills") {
      const d = (msg as Extract<WsMessage, { channel: "userFills" }>).data;
      if (d.isSnapshot) return; // history on connect — the feed already shows it
      this.fills.push(...d.fills);
      this.arrived();
    } else if (msg.channel === "orderUpdates") {
      for (const u of (msg as Extract<WsMessage, { channel: "orderUpdates" }>).data) {
        if (u.status !== "open" || this.seenOids.has(u.order.oid)) continue;
        if (u.order.timestamp < STARTED - 60_000) continue; // older orders replayed on reconnect
        this.seenOids.add(u.order.oid);
        this.orders.push(u.order);
        this.arrived();
      }
      if (this.seenOids.size > 50_000) this.seenOids = new Set([...this.seenOids].slice(-10_000));
    }
  }

  /** Returns events from bursts that have gone quiet. */
  async drain(windowMs: number): Promise<WhaleEvent[]> {
    const now = Date.now();
    if (!this.lastArrival) return [];
    if (now - this.lastArrival < QUIET_MS && now - this.firstArrival < MAX_HOLD_MS) return [];
    const fills = this.fills.splice(0);
    const orders = this.orders.splice(0);
    this.lastArrival = this.firstArrival = 0;
    const events = fillsToEvents(this.wallet.address, fills, windowMs);
    if (orders.length) {
      const resting = await restingOrders(this.wallet.address, orders);
      events.push(...ordersToEvents(this.wallet.address, resting, windowMs));
    }
    return events;
  }

  close() {
    this.closed = true;
    clearInterval(this.ping);
    this.ws?.close();
  }
}

/**
 * Keep only orders that are still resting on the book, using the REST open-orders list
 * (which also carries the reduce-only / trigger flags the WebSocket omits). Market makers
 * place and cancel thousands of orders a minute; only what's left standing is worth an alert.
 */
async function restingOrders(user: string, orders: RawOrder[]): Promise<RawOrder[]> {
  const dexs = [...new Set(orders.map((o) => (o.coin.includes(":") ? o.coin.split(":")[0] : "")))];
  const full = new Map<number, RawOrder>();
  await Promise.all(
    dexs.map(async (dex) => {
      try {
        const res = await fetch(INFO_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(dex ? { type: "frontendOpenOrders", user, dex } : { type: "frontendOpenOrders", user }),
        });
        for (const o of (await res.json()) as RawOrder[]) full.set(o.oid, o);
      } catch {}
    }),
  );
  return orders.flatMap((o) => (full.has(o.oid) ? [full.get(o.oid)!] : []));
}

// ---- main loop ----
const streams = new Map<string, WalletStream>();
const cooldowns = new Map<string, number>(); // limit-order alerts: one per wallet+coin+side per 30 min

async function syncWallets() {
  const wallets = await listWallets();
  const want = new Map(wallets.map((w) => [w.address, w]));
  for (const [addr, s] of streams) {
    if (!want.has(addr)) {
      s.close();
      streams.delete(addr);
      log(`[${s.wallet.name}] removed`);
    }
  }
  for (const w of wallets) {
    const s = streams.get(w.address);
    if (s) s.wallet = w; // pick up renames / alert toggles
    else streams.set(w.address, new WalletStream(w));
  }
}

async function tick() {
  const settings = await getSettings();
  const windowMs = settings.groupWindowSec * 1000;
  let users: Map<string, User> | null = null; // loaded once per tick, only if something is worth sending
  for (const s of streams.values()) {
    for (const e of await s.drain(windowMs)) {
      const { title, detail } = describe(e);
      // notable: passes the site's filters (what members get, minus wallets they muted).
      // notify: what the owner gets (their per-wallet switch and push channel on top).
      let notable = shouldNotify(e, settings);
      const key = cooldownKey(e);
      if (notable && key) {
        if (Date.now() - (cooldowns.get(key) ?? 0) < ORDER_COOLDOWN_MS) notable = false;
        else cooldowns.set(key, Date.now());
      }
      const notify = notable && s.wallet.alerts && settings.channels.push;
      log(`${notable ? "ALERT" : "skip "} ${s.wallet.name} · ${EVENT_LABEL[e.type]} · ${title} · ${detail}`);
      if (!notable || DRY) continue;
      try {
        users ??= new Map((await listUsers()).map((u) => [u.username, u]));
        const who = users;
        const r = await sendPush(
          {
            title: `${s.wallet.name}: ${title}`,
            body: detail,
            tag: `${e.address}:${e.coin}`,
            url: `/wallets/${e.address}`,
          },
          (sub) => wantsAlert(sub, who, { address: e.address, notify, notable }),
        );
        log(`  → pushed to ${r.sent} device(s)${r.failed ? `, ${r.failed} failed` : ""}`);
      } catch (err) {
        log("  → push failed:", (err as Error).message);
      }
    }
  }
}

async function main() {
  if (!DRY && !pushConfigured()) {
    console.error("VAPID keys missing. Run `npm run vapid`, add them to .env.local, or start with `--dry` to only print alerts.");
    process.exit(1);
  }
  log(`Tidewatch watcher started${DRY ? " (dry run: printing alerts, not sending)" : ""}`);
  await syncWallets();
  setInterval(() => syncWallets().catch((e) => log("wallet reload failed:", e.message)), WALLET_RELOAD_MS);
  setInterval(() => tick().catch((e) => log("tick failed:", e.message)), 3_000);
}

process.on("SIGINT", () => {
  for (const s of streams.values()) s.close();
  process.exit(0);
});

main();
