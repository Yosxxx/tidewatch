import { walletLabel } from "./format";
import "server-only";
import { getAccount, getOpenOrders, getPerpDexs, getUserFills } from "./hyperliquid";
import { fillsToEvents, ordersToEvents, shouldNotify } from "./events";
import { getSettings, listWallets } from "./store";
import type { Account, Wallet, WalletColor, WalletSnapshot, WhaleEvent } from "./types";

const emptyAccount = (dex: string): Account => ({
  dex,
  accountValue: 0,
  notional: 0,
  marginUsed: 0,
  withdrawable: 0,
  positions: [],
  time: Date.now(),
});

// Which builder dexes each wallet uses. Scanning all of them costs one request per dex,
// so do the full scan every 10 minutes and only refresh the active ones in between.
const DEX_SCAN_MS = 10 * 60_000;
const activeDexes = new Map<string, { dexes: string[]; at: number }>();

/** Main-market account plus every builder dex (e.g. xyz) where the wallet holds something. */
export async function getSnapshot(wallet: Wallet): Promise<WalletSnapshot> {
  try {
    const known = activeDexes.get(wallet.address);
    const fullScan = !known || Date.now() - known.at > DEX_SCAN_MS;
    const [core, dexs] = await Promise.all([
      getAccount(wallet.address),
      fullScan ? getPerpDexs().catch(() => [] as string[]) : Promise.resolve(known.dexes),
    ]);
    const builders = (
      await Promise.all(dexs.map((d) => getAccount(wallet.address, d).catch(() => emptyAccount(d))))
    ).filter((a) => a.positions.length > 0 || a.accountValue > 0);
    if (fullScan) activeDexes.set(wallet.address, { dexes: builders.map((b) => b.dex), at: Date.now() });
    return { wallet, core, builders };
  } catch (err) {
    return { wallet, core: emptyAccount(""), builders: [], error: (err as Error).message };
  }
}

export async function getSnapshots(): Promise<WalletSnapshot[]> {
  const wallets = await listWallets();
  return Promise.all(wallets.map(getSnapshot));
}

export type ActivityItem = WhaleEvent & {
  walletName: string;
  walletColor: WalletColor;
  /** Passes the site's alert filters (event types + minimum size). Drives the public feed and visitors' pop-ups. */
  notable: boolean;
  /** notable AND the owner has alerts on for this wallet. Drives the owner's pop-ups, unread count and push. */
  notify: boolean;
};

async function walletEvents(wallet: Wallet, windowMs: number): Promise<WhaleEvent[]> {
  const fills = await getUserFills(wallet.address).catch(() => []);
  // Builder-dex orders need their own request; only ask for dexes this wallet actually trades.
  const dexs = [...new Set(fills.map((f) => f.coin.split(":")).filter((p) => p.length === 2).map((p) => p[0]))];
  const orders = (
    await Promise.all(["", ...dexs].map((d) => getOpenOrders(wallet.address, d).catch(() => [])))
  ).flat();
  return [...fillsToEvents(wallet.address, fills, windowMs), ...ordersToEvents(wallet.address, orders, windowMs)];
}

export async function getActivity(opts: { address?: string; limit?: number } = {}): Promise<ActivityItem[]> {
  const [wallets, settings] = await Promise.all([listWallets(), getSettings()]);
  const targets = opts.address ? wallets.filter((w) => w.address === opts.address!.toLowerCase()) : wallets;
  const windowMs = settings.groupWindowSec * 1000;
  const lists = await Promise.all(
    targets.map(async (w) =>
      (await walletEvents(w, windowMs)).map(
        (e): ActivityItem => {
          const notable = shouldNotify(e, settings);
          return { ...e, walletName: walletLabel(w), walletColor: w.color, notable, notify: w.alerts && notable };
        },
      ),
    ),
  );
  return lists
    .flat()
    .sort((a, b) => b.time - a.time)
    .slice(0, opts.limit ?? 100);
}
