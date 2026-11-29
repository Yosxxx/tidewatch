export const WALLET_COLORS = ["blue", "red", "teal", "violet", "green"] as const;
export type WalletColor = (typeof WALLET_COLORS)[number];

export type Wallet = {
  address: string; // lowercase 0x… address
  name: string;
  color: WalletColor;
  alerts: boolean; // send notifications for this wallet
  addedAt: number; // ms epoch
};

export type Position = {
  coin: string; // e.g. "BTC" or "xyz:META"
  dex: string; // "" for the main perps market, or a builder dex name like "xyz"
  size: number; // signed: >0 long, <0 short
  entryPx: number;
  markPx: number; // positionValue / |size|
  value: number; // notional, USD
  unrealizedPnl: number;
  roe: number; // return on equity as a fraction (1 = 100%)
  leverage: number;
  marginMode: "cross" | "isolated";
  liquidationPx: number | null;
  marginUsed: number;
};

export type Account = {
  dex: string;
  accountValue: number;
  notional: number;
  marginUsed: number;
  withdrawable: number;
  positions: Position[];
  time: number;
};

export type WalletSnapshot = {
  wallet: Wallet;
  core: Account;
  builders: Account[]; // only builder dexes with an open position or balance
  error?: string;
};

export type EventType = "opened" | "increased" | "reduced" | "closed" | "flipped" | "limit" | "trigger";

export type WhaleEvent = {
  id: string;
  address: string;
  type: EventType;
  coin: string;
  side: "long" | "short" | "buy" | "sell";
  size: number; // absolute size traded / ordered
  avgPx: number;
  pxLow?: number; // for limit ladders
  pxHigh?: number;
  notional: number;
  realizedPnl?: number;
  positionAfter?: number; // signed
  orders?: number; // count, for limit / trigger events
  fills?: number;
  reduceOnly?: boolean;
  trigger?: "tp" | "sl"; // trigger orders: take-profit or stop-loss
  time: number; // ms epoch of the latest fill / order in the group
  startTime: number;
};

export type Settings = {
  notify: {
    opened: boolean;
    closed: boolean;
    resized: boolean; // increased / reduced / flipped
    limits: boolean;
    triggers: boolean;
  };
  minNotional: number; // USD; smaller events stay in the feed but do not notify
  groupWindowSec: number; // fills closer than this are merged into one event
  channels: { toast: boolean; push: boolean };
};

export const DEFAULT_SETTINGS: Settings = {
  notify: { opened: true, closed: true, resized: true, limits: true, triggers: false },
  minNotional: 250_000,
  groupWindowSec: 300,
  channels: { toast: true, push: true },
};

/** One of a wallet's fills, as plotted on the position chart. */
export type FillPoint = {
  time: number;
  px: number;
  sz: number;
  side: "buy" | "sell";
  dir: string; // "Open Long", "Close Short", …
  closedPnl: number;
};

/** Hyperliquid limits user-specific websocket subscriptions to 10 unique users per IP. */
export const MAX_WALLETS = 10;
