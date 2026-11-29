import { walletLabel } from "./format";
import { cooldownKey, describe, EVENT_LABEL, ORDER_COOLDOWN_MS, shouldNotify } from "./events";
import { sendPush, wantsAlert } from "./push";
import { listUsers, type User } from "./store";
import type { Settings, Wallet, WhaleEvent } from "./types";

/** Last alert time per cooldown key (limit/trigger ladders), so market makers don't spam. */
export type Cooldowns = Record<string, number>;

export type Delivery = { wallet: string; event: string; title: string; alerted: boolean; sent: number; failed: number };

/** Drop cooldowns that have run out. */
export function pruneCooldowns(c: Cooldowns, now = Date.now()): Cooldowns {
  return Object.fromEntries(Object.entries(c).filter(([, t]) => now - t < ORDER_COOLDOWN_MS));
}

/**
 * Decide and send pushes for one wallet's new events. Used by both the WebSocket watcher and the
 * once-a-minute check (lib/poller.ts), so both send exactly the same alerts.
 * - notable: passes the site's filters (members get these, minus wallets they muted)
 * - notify: the owner's alerts (their per-wallet switch and push channel on top)
 */
export async function deliverEvents(
  wallet: Wallet,
  events: WhaleEvent[],
  settings: Settings,
  cooldowns: Cooldowns,
  opts: { dry?: boolean; users?: () => Promise<Map<string, User>> } = {},
): Promise<Delivery[]> {
  const out: Delivery[] = [];
  let users: Map<string, User> | null = null;
  for (const e of events) {
    const { title, detail } = describe(e);
    let notable = shouldNotify(e, settings);
    const key = cooldownKey(e);
    if (notable && key) {
      if (Date.now() - (cooldowns[key] ?? 0) < ORDER_COOLDOWN_MS) notable = false;
      else cooldowns[key] = Date.now();
    }
    const notify = notable && wallet.alerts && settings.channels.push;
    const d: Delivery = { wallet: walletLabel(wallet), event: EVENT_LABEL[e.type], title: `${title} · ${detail}`, alerted: notable, sent: 0, failed: 0 };
    out.push(d);
    if (!notable || opts.dry) continue;
    try {
      users ??= opts.users ? await opts.users() : new Map((await listUsers()).map((u) => [u.username, u]));
      const who = users;
      const r = await sendPush(
        { title: `${walletLabel(wallet)}: ${title}`, body: detail, tag: `${e.address}:${e.coin}`, url: `/wallets/${e.address}` },
        (sub) => wantsAlert(sub, who, { address: e.address, notify, notable }),
      );
      d.sent = r.sent;
      d.failed = r.failed;
    } catch (err) {
      console.error("[alerts] push failed:", (err as Error).message);
      d.failed = -1;
    }
  }
  return out;
}
