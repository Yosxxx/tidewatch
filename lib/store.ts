import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PushSubscription } from "web-push";
import { DEFAULT_SETTINGS, MAX_WALLETS, WALLET_COLORS, type Settings, type Wallet, type WalletColor } from "./types";

/**
 * A deliberately small JSON-file store. It works for running locally or on a
 * single server (where the watcher runs too). For serverless hosting, swap
 * these functions for a database — nothing else needs to change.
 */
// turbopackIgnore: this is runtime data, not something to bundle or trace.
const DATA_DIR = process.env.DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

const SEED_WALLETS: Wallet[] = [
  { address: "0x469e9a7f624b04c24f0e64edf8d8a277e6bf58a5", name: "Whale 01", color: "blue", alerts: true, addedAt: Date.UTC(2026, 10, 12) },
  { address: "0xbf732ea04197942783e34730ed6e0f6099575d58", name: "Whale 02", color: "red", alerts: true, addedAt: Date.UTC(2026, 10, 18) },
  { address: "0x3ff54fd26855db3758d0b5ae7aed47440c47f705", name: "Whale 03", color: "teal", alerts: true, addedAt: Date.UTC(2026, 10, 27) },
];

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path.join(DATA_DIR, file), "utf8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw err;
  }
}

// Serialize writes per file so concurrent requests can't interleave.
const queues = new Map<string, Promise<unknown>>();
async function writeJson(file: string, value: unknown) {
  const prev = queues.get(file) ?? Promise.resolve();
  const next = prev.then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const target = path.join(DATA_DIR, file);
    const tmp = `${target}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 2));
    await rename(tmp, target);
  });
  queues.set(file, next.catch(() => {}));
  return next;
}

// ---------- Wallets ----------
export const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export class StoreError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function listWallets(): Promise<Wallet[]> {
  return readJson<Wallet[]>("wallets.json", SEED_WALLETS);
}

export async function getWallet(address: string): Promise<Wallet | undefined> {
  return (await listWallets()).find((w) => w.address === address.toLowerCase());
}

function cleanName(name: unknown, fallback: string) {
  const s = typeof name === "string" ? name.trim().slice(0, 40) : "";
  return s || fallback;
}

function cleanColor(color: unknown, fallback: WalletColor): WalletColor {
  return WALLET_COLORS.includes(color as WalletColor) ? (color as WalletColor) : fallback;
}

export async function addWallet(input: { address?: unknown; name?: unknown; color?: unknown; alerts?: unknown }) {
  const address = typeof input.address === "string" ? input.address.trim() : "";
  if (!ADDRESS_RE.test(address)) throw new StoreError("Enter a 42-character address starting with 0x.");
  const wallets = await listWallets();
  const lower = address.toLowerCase();
  if (wallets.some((w) => w.address === lower)) throw new StoreError("You're already tracking this wallet.", 409);
  if (wallets.length >= MAX_WALLETS) throw new StoreError(`You can track up to ${MAX_WALLETS} wallets.`, 422);
  const wallet: Wallet = {
    address: lower,
    name: cleanName(input.name, `Whale ${String(wallets.length + 1).padStart(2, "0")}`),
    color: cleanColor(input.color, WALLET_COLORS[wallets.length % WALLET_COLORS.length]),
    alerts: input.alerts === undefined ? true : !!input.alerts,
    addedAt: Date.now(),
  };
  await writeJson("wallets.json", [...wallets, wallet]);
  return wallet;
}

export async function updateWallet(address: string, patch: { name?: unknown; color?: unknown; alerts?: unknown }) {
  const wallets = await listWallets();
  const i = wallets.findIndex((w) => w.address === address.toLowerCase());
  if (i === -1) throw new StoreError("Wallet not found.", 404);
  const w = wallets[i];
  const updated: Wallet = {
    ...w,
    name: patch.name === undefined ? w.name : cleanName(patch.name, w.name),
    color: patch.color === undefined ? w.color : cleanColor(patch.color, w.color),
    alerts: patch.alerts === undefined ? w.alerts : !!patch.alerts,
  };
  wallets[i] = updated;
  await writeJson("wallets.json", wallets);
  return updated;
}

export async function removeWallet(address: string) {
  const wallets = await listWallets();
  const next = wallets.filter((w) => w.address !== address.toLowerCase());
  if (next.length === wallets.length) throw new StoreError("Wallet not found.", 404);
  await writeJson("wallets.json", next);
}

// ---------- Settings ----------
export async function getSettings(): Promise<Settings> {
  const s = await readJson<Partial<Settings>>("settings.json", {});
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    notify: { ...DEFAULT_SETTINGS.notify, ...s.notify },
    channels: { ...DEFAULT_SETTINGS.channels, ...s.channels },
  };
}

export async function saveSettings(input: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings();
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const next: Settings = {
    notify: {
      opened: bool(input.notify?.opened, cur.notify.opened),
      closed: bool(input.notify?.closed, cur.notify.closed),
      resized: bool(input.notify?.resized, cur.notify.resized),
      limits: bool(input.notify?.limits, cur.notify.limits),
      triggers: bool(input.notify?.triggers, cur.notify.triggers),
    },
    minNotional:
      typeof input.minNotional === "number" && input.minNotional >= 0 ? Math.round(input.minNotional) : cur.minNotional,
    groupWindowSec:
      typeof input.groupWindowSec === "number" && input.groupWindowSec >= 10 && input.groupWindowSec <= 3600
        ? Math.round(input.groupWindowSec)
        : cur.groupWindowSec,
    channels: {
      toast: bool(input.channels?.toast, cur.channels.toast),
      push: bool(input.channels?.push, cur.channels.push),
    },
  };
  await writeJson("settings.json", next);
  return next;
}

// ---------- Push subscriptions ----------
export async function listSubscriptions(): Promise<PushSubscription[]> {
  return readJson<PushSubscription[]>("subscriptions.json", []);
}

export async function saveSubscription(sub: PushSubscription) {
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new StoreError("Invalid push subscription.");
  const subs = (await listSubscriptions()).filter((s) => s.endpoint !== sub.endpoint);
  await writeJson("subscriptions.json", [...subs, { endpoint: sub.endpoint, keys: sub.keys }]);
}

export async function removeSubscription(endpoint: string) {
  const subs = await listSubscriptions();
  await writeJson("subscriptions.json", subs.filter((s) => s.endpoint !== endpoint));
}
