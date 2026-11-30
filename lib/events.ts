import type { RawFill, RawOrder } from "./hyperliquid";
import type { EventType, Settings, WhaleEvent } from "./types";
import { coinLabel, price, signedUsd, size as fmtSize, usd } from "./format";

const PERP_DIRS = new Set(["Open Long", "Open Short", "Close Long", "Close Short", "Long > Short", "Short > Long"]);
const EPS = 1e-9;

function isPerpFill(f: RawFill) {
  return !f.coin.startsWith("@") && !f.coin.includes("/") && PERP_DIRS.has(f.dir);
}

/**
 * Turn raw fills into whale-sized events. Big orders arrive as dozens of fills;
 * fills on the same coin and direction that are closer than `windowMs` become one event.
 */
export function fillsToEvents(address: string, fills: RawFill[], windowMs: number): WhaleEvent[] {
  const sorted = fills.filter(isPerpFill).sort((a, b) => a.time - b.time || (a.tid ?? 0) - (b.tid ?? 0));
  const open = new Map<string, RawFill[]>();
  const groups: RawFill[][] = [];
  for (const f of sorted) {
    const key = f.coin + "|" + f.dir;
    const g = open.get(key);
    if (g && f.time - g[g.length - 1].time <= windowMs) g.push(f);
    else {
      if (g) groups.push(g);
      open.set(key, [f]);
    }
  }
  groups.push(...open.values());
  return groups.map((g) => groupToEvent(address, g)).sort((a, b) => b.time - a.time);
}

function groupToEvent(address: string, g: RawFill[]): WhaleEvent {
  const first = g[0];
  const last = g[g.length - 1];
  // Fills in a group share one direction, so the position moves monotonically.
  // The starting position is the lowest startPosition for buys and the highest for sells —
  // this stays correct even when many fills share a timestamp and arrive out of order.
  const starts = g.map((f) => Number(f.startPosition));
  const before = first.side === "B" ? Math.min(...starts) : Math.max(...starts);
  let delta = 0;
  let notional = 0;
  let qty = 0;
  let pnl = 0;
  for (const f of g) {
    const sz = Number(f.sz);
    delta += f.side === "B" ? sz : -sz;
    notional += sz * Number(f.px);
    qty += sz;
    pnl += Number(f.closedPnl);
  }
  const after = before + delta;
  const flat = (x: number) => Math.abs(x) < EPS * Math.max(1, Math.abs(before), Math.abs(delta));

  let type: EventType;
  if (flat(before) && !flat(after)) type = "opened";
  else if (flat(after) && !flat(before)) type = "closed";
  else if (Math.sign(before) !== Math.sign(after)) type = "flipped";
  else if (Math.abs(after) > Math.abs(before)) type = "increased";
  else type = "reduced";

  const sideOf = (x: number): "long" | "short" => (x > 0 ? "long" : "short");
  return {
    id: `${address}:${first.coin}:${first.dir}:${first.time}`,
    address,
    type,
    coin: first.coin,
    side: type === "closed" ? sideOf(before) : sideOf(after),
    size: type === "flipped" ? Math.abs(after) : qty,
    avgPx: qty ? notional / qty : 0,
    notional,
    realizedPnl: type === "opened" || type === "increased" ? undefined : pnl,
    positionAfter: after,
    fills: g.length,
    time: last.time,
    startTime: first.time,
  };
}

/** Group resting orders placed together (same coin, side, reduce-only flag) into one event. */
/** Trigger orders are take-profits or stop-losses; Hyperliquid's orderType says which ("Take Profit Market", "Stop Limit"…). */
function triggerKind(o: RawOrder): "tp" | "sl" | undefined {
  if (!o.isTrigger) return undefined;
  return /take profit/i.test(o.orderType ?? "") ? "tp" : "sl";
}

export function ordersToEvents(address: string, orders: RawOrder[], windowMs: number): WhaleEvent[] {
  const sorted = [...orders].sort((a, b) => a.timestamp - b.timestamp);
  const open = new Map<string, RawOrder[]>();
  const groups: RawOrder[][] = [];
  for (const o of sorted) {
    const key = [o.coin, o.side, !!o.reduceOnly, !!o.isTrigger, triggerKind(o)].join("|");
    const g = open.get(key);
    if (g && o.timestamp - g[g.length - 1].timestamp <= windowMs) g.push(o);
    else {
      if (g) groups.push(g);
      open.set(key, [o]);
    }
  }
  groups.push(...open.values());
  return groups
    .map((g): WhaleEvent => {
      const first = g[0];
      const trigger = !!first.isTrigger;
      const pxs = g.map((o) => Number(trigger ? o.triggerPx : o.limitPx));
      const sz = g.reduce((s, o) => s + Number(o.sz), 0);
      const notional = g.reduce((s, o) => s + Number(o.sz) * Number(o.limitPx), 0);
      return {
        id: `${address}:orders:${first.coin}:${first.side}:${!!first.reduceOnly}:${trigger}:${first.timestamp}`,
        address,
        type: trigger ? "trigger" : "limit",
        coin: first.coin,
        side: first.side === "B" ? "buy" : "sell",
        size: sz,
        avgPx: sz ? notional / sz : 0,
        pxLow: Math.min(...pxs),
        pxHigh: Math.max(...pxs),
        notional,
        orders: g.length,
        reduceOnly: !!first.reduceOnly,
        trigger: triggerKind(first),
        time: g[g.length - 1].timestamp,
        startTime: first.timestamp,
      };
    })
    .sort((a, b) => b.time - a.time);
}

export function settingFor(type: EventType): keyof Settings["notify"] {
  switch (type) {
    case "opened":
      return "opened";
    case "closed":
      return "closed";
    case "limit":
      return "limits";
    case "trigger":
      return "triggers";
    default:
      return "resized";
  }
}

/**
 * Market makers re-post their limit ladders every minute. Alert once per
 * wallet + coin + side, then stay quiet for this long.
 */
export const ORDER_COOLDOWN_MS = 30 * 60_000;

export function cooldownKey(e: WhaleEvent): string | null {
  if (e.type !== "limit" && e.type !== "trigger") return null;
  return `${e.address}:${e.coin}:${e.type}:${e.side}:${!!e.reduceOnly}`;
}

export function shouldNotify(e: WhaleEvent, s: Settings): boolean {
  if (!s.notify[settingFor(e.type)]) return false;
  if (e.type === "trigger") return true; // trigger orders often have size 0 (= whole position)
  return e.notional >= s.minNotional;
}

export const EVENT_LABEL: Record<EventType, string> = {
  opened: "Opened",
  increased: "Increased",
  reduced: "Reduced",
  closed: "Closed",
  flipped: "Flipped",
  limit: "Limit orders",
  trigger: "TP / SL",
};

/** Human text shared by the feed, in-app toasts and push notifications. */
export function describe(e: WhaleEvent): { title: string; detail: string } {
  const c = coinLabel(e.coin);
  const venue = e.coin.includes(":") ? ` · ${e.coin.split(":")[0]} market` : "";
  const avg = `@ ${price(e.avgPx)} avg`;
  const realized = e.realizedPnl !== undefined ? ` · ${signedUsd(e.realizedPnl)} realized` : "";
  const now = e.positionAfter !== undefined ? ` · now ${fmtSize(e.positionAfter)} ${c}` : "";
  switch (e.type) {
    case "opened":
      return { title: `Opened ${c} ${e.side} · ${fmtSize(e.size)} ${c}`, detail: `${avg} · ${usd(e.notional)}${venue}` };
    case "increased":
      return { title: `Added to ${c} ${e.side} · +${fmtSize(e.size)} ${c}`, detail: `${avg}${now}${venue}` };
    case "reduced":
      return { title: `Trimmed ${c} ${e.side} · −${fmtSize(e.size)} ${c}`, detail: `${avg}${realized}${now}` };
    case "closed":
      return { title: `Closed ${c} ${e.side} · ${fmtSize(e.size)} ${c}`, detail: `${avg}${realized}` };
    case "flipped":
      return { title: `Flipped ${c} to ${e.side} · ${fmtSize(e.size)} ${c}`, detail: `${avg}${realized}` };
    case "limit": {
      // Plain words instead of bid/ask: a limit buy is a "limit long", a limit sell a "limit short".
      // Reduce-only orders only close a position, so they read as a take profit on it.
      const n = `${e.orders} order${e.orders === 1 ? "" : "s"}`;
      const title = e.reduceOnly
        ? `Take profit on the ${c} ${e.side === "buy" ? "short" : "long"} · ${n}`
        : `Limit ${e.side === "buy" ? "long" : "short"} on ${c} · ${n}`;
      const range = e.pxLow === e.pxHigh ? price(e.pxLow!) : `${price(e.pxLow!)}–${price(e.pxHigh!)}`;
      return { title, detail: `${fmtSize(e.size)} ${c} · ${range}` };
    }
    case "trigger":
      return {
        title: `Set ${e.orders} TP/SL trigger${e.orders === 1 ? "" : "s"} on ${c}`,
        detail: `Trigger ${e.pxLow === e.pxHigh ? price(e.pxLow!) : `${price(e.pxLow!)}–${price(e.pxHigh!)}`}`,
      };
  }
}

/**
 * Push notification text: a strong signal first, the whale on its own line, then one plain line.
 *   title: "🟢 LONG · BTC"
 *   body:  "Whale 01
Opened 25 BTC @ $94,180 · $2.35M"
 * `wallet` is the display name (walletLabel: custom name, or "0x469e9…f58a5").
 */
export function pushMessage(e: WhaleEvent, wallet: string): { title: string; body: string } {
  const c = coinLabel(e.coin);
  const dex = e.coin.includes(":") ? ` (${e.coin.split(":")[0]})` : "";
  const coin = c + dex;
  const sz = `${fmtSize(e.size)} ${c}`;
  const at = `@ ${price(e.avgPx)}`;
  const now = e.positionAfter !== undefined ? ` · now ${fmtSize(Math.abs(e.positionAfter))} ${c}` : "";
  const pnl = e.realizedPnl !== undefined ? `${signedUsd(e.realizedPnl)} ${e.realizedPnl >= 0 ? "profit" : "loss"}` : "";
  const range = e.pxLow !== undefined && e.pxHigh !== undefined ? (e.pxLow === e.pxHigh ? price(e.pxLow) : `${price(e.pxLow)}–${price(e.pxHigh)}`) : price(e.avgPx);
  const orders = e.orders ? ` · ${e.orders} order${e.orders === 1 ? "" : "s"}` : "";
  const side = e.side === "long" ? "🟢 LONG" : "🔴 SHORT";
  // A trigger or reduce-only order that buys protects a short; one that sells protects a long.
  const protects = e.side === "buy" ? "short" : "long";

  let title: string;
  let line: string;
  switch (e.type) {
    case "opened":
      title = side;
      line = `Opened ${sz} ${at} · ${usd(e.notional)}`;
      break;
    case "increased":
      title = `${side} +`;
      line = `Added ${sz} ${at}${now}`;
      break;
    case "reduced":
      title = `${side} −`;
      line = `Trimmed ${sz} ${at}${pnl ? ` · ${pnl}` : ""}${now}`;
      break;
    case "closed":
      title = `${(e.realizedPnl ?? 0) >= 0 ? "✅" : "❌"} CLOSED ${e.side === "long" ? "LONG" : "SHORT"}`;
      line = pnl ? `${pnl} · ${sz} ${at}` : `${sz} ${at}`;
      break;
    case "flipped":
      title = `🔄 FLIP TO ${e.side === "long" ? "LONG" : "SHORT"}`;
      line = `${sz} ${at}${pnl ? ` · ${pnl} on the ${e.side === "long" ? "short" : "long"}` : ""}`;
      break;
    case "limit":
      if (e.reduceOnly) {
        title = "🎯 TP";
        line = `Take profit on ${sz} at ${range}${orders}`;
      } else {
        title = e.side === "buy" ? "🟩 LIMIT LONG" : "🟥 LIMIT SHORT";
        line = `${sz} at ${range}${orders}`;
      }
      break;
    case "trigger": {
      const what = e.trigger === "tp" ? "Take profit" : "Stop loss";
      title = e.trigger === "tp" ? "🎯 TP" : "🛑 SL";
      line = e.size > 0 ? `${what} on ${sz} at ${range}` : `${what} at ${range} on the ${c} ${protects}`;
      break;
    }
  }
  return { title: `${title} · ${coin}`, body: `${wallet}
${line}` };
}
