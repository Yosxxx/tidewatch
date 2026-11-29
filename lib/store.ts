import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { PushSubscription } from "web-push";
import { normalizeUsername, usernameError } from "./rules";
import { DEFAULT_SETTINGS, MAX_WALLETS, WALLET_COLORS, type Settings, type Wallet, type WalletColor } from "./types";

/**
 * The only storage layer. Everything is a small JSON document (wallets, settings,
 * push subscriptions, users), kept in one of two places:
 *   - DATABASE_URL set (Neon Postgres, e.g. on Vercel): table `tidewatch_docs`
 *   - otherwise: JSON files in data/ (local dev, or a single always-on server)
 * The documents are tiny (≤10 wallets), so whole-document read/modify/write is fine.
 */
// turbopackIgnore: this is runtime data, not something to bundle or trace.
const DATA_DIR = process.env.DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

export const storageKind = (): "postgres" | "files" => (process.env.DATABASE_URL ? "postgres" : "files");

const SEED_WALLETS: Wallet[] = [
  { address: "0x469e9a7f624b04c24f0e64edf8d8a277e6bf58a5", name: "Whale 01", color: "blue", alerts: true, addedAt: Date.UTC(2026, 10, 12) },
  { address: "0xbf732ea04197942783e34730ed6e0f6099575d58", name: "Whale 02", color: "red", alerts: true, addedAt: Date.UTC(2026, 10, 18) },
  { address: "0x3ff54fd26855db3758d0b5ae7aed47440c47f705", name: "Whale 03", color: "teal", alerts: true, addedAt: Date.UTC(2026, 10, 27) },
];

export type DocKey = "wallets" | "settings" | "subscriptions" | "users" | "poller";

// ---------- Postgres backend ----------
let sqlClient: NeonQueryFunction<false, false> | null = null;
let tableReady: Promise<unknown> | null = null;
function db() {
  sqlClient ??= neon(process.env.DATABASE_URL!);
  tableReady ??= sqlClient`
    CREATE TABLE IF NOT EXISTS tidewatch_docs (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`.catch((err: unknown) => {
    tableReady = null; // retry on the next call
    throw err;
  });
  return { sql: sqlClient, ready: tableReady };
}

// ---------- file backend ----------
async function readFileDoc<T>(key: DocKey): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path.join(DATA_DIR, `${key}.json`), "utf8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

async function writeFileDoc(key: DocKey, value: unknown) {
  await mkdir(DATA_DIR, { recursive: true });
  const target = path.join(DATA_DIR, `${key}.json`);
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2));
  await rename(tmp, target);
}

// ---------- documents ----------
export async function readDoc<T>(key: DocKey, fallback: T): Promise<T> {
  if (storageKind() === "files") return (await readFileDoc<T>(key)) ?? fallback;
  const { sql, ready } = db();
  await ready;
  const rows = (await sql`SELECT value FROM tidewatch_docs WHERE key = ${key}`) as { value: T }[];
  return rows.length ? rows[0].value : fallback;
}

// Serialize writes per document (within this process) so concurrent requests can't interleave.
const queues = new Map<string, Promise<unknown>>();
export async function writeDoc(key: DocKey, value: unknown) {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(async () => {
    if (storageKind() === "files") return writeFileDoc(key, value);
    const { sql, ready } = db();
    await ready;
    await sql`
      INSERT INTO tidewatch_docs (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  });
  queues.set(key, next.catch(() => {}));
  return next;
}

export class StoreError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// ---------- Wallets ----------
export const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export async function listWallets(): Promise<Wallet[]> {
  return readDoc<Wallet[]>("wallets", SEED_WALLETS);
}

export async function getWallet(address: string): Promise<Wallet | undefined> {
  return (await listWallets()).find((w) => w.address === address.toLowerCase());
}

/** Custom names are optional: "" means "show the short address" (see walletLabel). */
function cleanName(name: unknown) {
  return typeof name === "string" ? name.trim().slice(0, 40) : "";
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
    name: cleanName(input.name),
    color: cleanColor(input.color, WALLET_COLORS[wallets.length % WALLET_COLORS.length]),
    alerts: input.alerts === undefined ? true : !!input.alerts,
    addedAt: Date.now(),
  };
  await writeDoc("wallets", [...wallets, wallet]);
  return wallet;
}

export async function updateWallet(address: string, patch: { name?: unknown; color?: unknown; alerts?: unknown }) {
  const wallets = await listWallets();
  const i = wallets.findIndex((w) => w.address === address.toLowerCase());
  if (i === -1) throw new StoreError("Wallet not found.", 404);
  const w = wallets[i];
  const updated: Wallet = {
    ...w,
    name: patch.name === undefined ? w.name : cleanName(patch.name),
    color: patch.color === undefined ? w.color : cleanColor(patch.color, w.color),
    alerts: patch.alerts === undefined ? w.alerts : !!patch.alerts,
  };
  wallets[i] = updated;
  await writeDoc("wallets", wallets);
  return updated;
}

/** Save a new order for the wallets (the order the overview, lists and alerts use). Must list each wallet once. */
export async function reorderWallets(order: unknown): Promise<Wallet[]> {
  const wallets = await listWallets();
  const wanted = Array.isArray(order) ? order.map((a) => String(a).toLowerCase()) : [];
  const byAddr = new Map(wallets.map((w) => [w.address, w]));
  if (wanted.length !== wallets.length || new Set(wanted).size !== wanted.length || !wanted.every((a) => byAddr.has(a))) {
    throw new StoreError("The new order must list every tracked wallet exactly once.");
  }
  const next = wanted.map((a) => byAddr.get(a)!);
  await writeDoc("wallets", next);
  return next;
}

export async function removeWallet(address: string) {
  const wallets = await listWallets();
  const next = wallets.filter((w) => w.address !== address.toLowerCase());
  if (next.length === wallets.length) throw new StoreError("Wallet not found.", 404);
  await writeDoc("wallets", next);
}

// ---------- Settings ----------
export async function getSettings(): Promise<Settings> {
  const s = await readDoc<Partial<Settings>>("settings", {});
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
  await writeDoc("settings", next);
  return next;
}

// ---------- Push subscriptions ----------
/** A device that turned on push. `username` is the account that did it (missing on old ones = the owner's). */
export type StoredSubscription = PushSubscription & { username?: string };

export async function listSubscriptions(): Promise<StoredSubscription[]> {
  return readDoc<StoredSubscription[]>("subscriptions", []);
}

export async function saveSubscription(sub: PushSubscription, username: string) {
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new StoreError("Invalid push subscription.");
  const subs = (await listSubscriptions()).filter((s) => s.endpoint !== sub.endpoint);
  await writeDoc("subscriptions", [...subs, { endpoint: sub.endpoint, keys: sub.keys, username }]);
}

export async function removeSubscription(endpoint: string) {
  const subs = await listSubscriptions();
  await writeDoc("subscriptions", subs.filter((s) => s.endpoint !== endpoint));
}

// ---------- Users ----------
// owner: can edit wallets/settings and use push (made with `npm run user`).
// member: signed up on the site; greeted by name, otherwise read-only like a visitor.
export type Role = "owner" | "member";
export type User = {
  username: string;
  passwordHash: string;
  createdAt: number;
  role: Role;
  muted?: string[]; // members: wallet addresses they don't want alerts for (pop-ups and push)
};

// Users saved before roles existed were all made by the site owner.
const withRole = (u: Omit<User, "role"> & { role?: Role }): User => ({ ...u, role: u.role ?? "owner" });

export async function listUsers(): Promise<User[]> {
  return (await readDoc<User[]>("users", [])).map(withRole);
}

export async function getUser(username: string): Promise<User | undefined> {
  const name = normalizeUsername(username);
  return (await listUsers()).find((u) => u.username === name);
}

/** Creates the user, or replaces the password of an existing one (keeping their role unless one is given). */
export async function saveUser(username: string, passwordHash: string, role?: Role): Promise<User> {
  const name = normalizeUsername(username);
  const invalid = usernameError(name);
  if (invalid) throw new StoreError(invalid);
  const users = await listUsers();
  const existing = users.find((u) => u.username === name);
  const user: User = {
    username: name,
    passwordHash,
    createdAt: existing?.createdAt ?? Date.now(),
    role: role ?? existing?.role ?? "owner",
  };
  await writeDoc("users", [...users.filter((u) => u.username !== name), user]);
  return user;
}

/** Sign-up: creates a new member; fails if the name is taken. */
export async function createMember(username: string, passwordHash: string): Promise<User> {
  const name = normalizeUsername(username);
  const invalid = usernameError(name);
  if (invalid) throw new StoreError(invalid);
  if (await getUser(name)) throw new StoreError("That username is taken.", 409);
  return saveUser(name, passwordHash, "member");
}

export async function setRole(username: string, role: Role): Promise<User> {
  const user = await getUser(username);
  if (!user) throw new StoreError("User not found.", 404);
  return saveUser(user.username, user.passwordHash, role);
}

/** A member's muted wallets (applies to their pop-ups and push). Only tracked wallet addresses are kept. */
export async function setMuted(username: string, muted: unknown): Promise<string[]> {
  const user = await getUser(username);
  if (!user) throw new StoreError("User not found.", 404);
  const tracked = new Set((await listWallets()).map((w) => w.address));
  const list = Array.isArray(muted) ? [...new Set(muted.map((a) => String(a).toLowerCase()).filter((a) => tracked.has(a)))] : [];
  const users = await listUsers();
  await writeDoc("users", users.map((u) => (u.username === user.username ? { ...u, muted: list } : u)));
  return list;
}

export async function removeUser(username: string) {
  const name = normalizeUsername(username);
  const users = await listUsers();
  const next = users.filter((u) => u.username !== name);
  if (next.length === users.length) throw new StoreError("User not found.", 404);
  await writeDoc("users", next);
}
