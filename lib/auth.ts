import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { DUMMY_HASH, verifyPasswordHash } from "./password";
import { getUser, type Role, type User } from "./store";

/**
 * Username + password accounts with a JWT session cookie.
 * - owner (made with `npm run user -- add`, or promoted): can edit wallets, alert settings and use push.
 * - member (signed up on /signup): greeted by name, otherwise read-only like a visitor.
 *
 * - Users live in the store (Postgres or data/users.json).
 * - JWT_SECRET (env, ≥32 chars) signs the HS256 token kept in the `tw_session` cookie.
 * - The token carries a fingerprint of the user's password hash, so changing a password or
 *   removing a user signs that user out everywhere. Changing JWT_SECRET signs out everyone.
 */
export const SESSION_COOKIE = "tw_session";
export const SESSION_DAYS = 90;

function secretKey(): Uint8Array | null {
  const s = process.env.JWT_SECRET;
  return s && s.length >= 32 ? new TextEncoder().encode(s) : null;
}

export function authConfigured(): boolean {
  return secretKey() !== null;
}

const fingerprint = (u: User) => createHash("sha256").update(u.passwordHash).digest("base64url").slice(0, 16);

/** Returns the user if the username and password match. Takes the same time for unknown users. */
export async function checkCredentials(username: string, password: string): Promise<User | null> {
  if (!username || !password) return null;
  const user = await getUser(username);
  const ok = verifyPasswordHash(password, user?.passwordHash ?? DUMMY_HASH);
  return user && ok ? user : null;
}

export async function createSessionToken(user: User): Promise<string> {
  const key = secretKey();
  if (!key) throw new Error("JWT_SECRET is not configured");
  return new SignJWT({ pv: fingerprint(user) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.username)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key);
}

export type Session = { username: string; role: Role; muted: string[] };

async function verifySessionToken(token: string | undefined): Promise<Session | null> {
  const key = secretKey();
  if (!key || !token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    const user = await getUser(payload.sub);
    if (!user || payload.pv !== fingerprint(user)) return null; // removed, or password changed
    return { username: user.username, role: user.role, muted: user.muted ?? [] };
  } catch {
    return null; // bad signature, expired, malformed
  }
}

/** The signed-in user for this request, or null. Cached per request. */
export const getSession = cache(async () => verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value));

/** For Server Components and Route Handlers: may this request edit? (owners only) */
export async function isOwner(): Promise<boolean> {
  return (await getSession())?.role === "owner";
}

/**
 * Guard for write routes: 401 for visitors, 403 for members, null when an owner may proceed.
 *   const denied = await requireOwner(); if (denied) return denied;
 */
export async function requireOwner(): Promise<NextResponse | null> {
  const session = await getSession();
  if (session?.role === "owner") return null;
  if (session) return NextResponse.json({ error: "Only the site owner can do this." }, { status: 403 });
  return NextResponse.json({ error: "Log in to do this." }, { status: 401 });
}

/** Guard for routes any signed-in user may use: the session, or a 401 response for visitors. */
export async function requireUser(): Promise<Session | NextResponse> {
  const session = await getSession();
  return session ?? NextResponse.json({ error: "Log in to do this." }, { status: 401 });
}

export function sessionCookieOptions(maxAgeSec = SESSION_DAYS * 86_400) {
  return {
    httpOnly: true, // page scripts can't read it
    secure: process.env.NODE_ENV === "production", // HTTPS only once deployed (localhost works in dev)
    sameSite: "lax" as const, // other sites can't make your browser send it with their requests
    path: "/",
    maxAge: maxAgeSec,
  };
}

// ---------- login attempt limit (in memory, per IP; per instance on serverless) ----------
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;
const attempts = new Map<string, { count: number; first: number; lockedUntil: number }>();

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** Returns seconds to wait if this IP is locked out, otherwise 0. */
export function loginLockedFor(ip: string): number {
  const a = attempts.get(ip);
  if (!a || a.lockedUntil <= Date.now()) return 0;
  return Math.ceil((a.lockedUntil - Date.now()) / 1000);
}

export function recordLoginFailure(ip: string) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now - a.first > LOCK_MS) {
    attempts.set(ip, { count: 1, first: now, lockedUntil: 0 });
    return;
  }
  a.count++;
  if (a.count >= MAX_ATTEMPTS) a.lockedUntil = now + LOCK_MS;
}

export function recordLoginSuccess(ip: string) {
  attempts.delete(ip);
}

// ---------- sign-up limit (in memory, per IP; per instance on serverless) ----------
const SIGNUPS_PER_HOUR = 3;
const signups = new Map<string, number[]>();

/** Returns seconds to wait if this IP made too many accounts recently, otherwise 0. */
export function signupLockedFor(ip: string): number {
  const now = Date.now();
  const recent = (signups.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  signups.set(ip, recent);
  return recent.length >= SIGNUPS_PER_HOUR ? Math.ceil((recent[0] + 3_600_000 - now) / 1000) : 0;
}

export function recordSignup(ip: string) {
  signups.set(ip, [...(signups.get(ip) ?? []), Date.now()]);
}
