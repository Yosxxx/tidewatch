import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authConfigured, clientIp, createSessionToken, recordSignup, SESSION_COOKIE, sessionCookieOptions, signupLockedFor } from "@/lib/auth";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/password";
import { createMember, StoreError } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Creates a member account (read-only, greeted by name) and signs it in. */
export async function POST(req: Request) {
  if (!authConfigured()) {
    return NextResponse.json({ error: "Accounts aren't set up on the server (JWT_SECRET is missing)." }, { status: 503 });
  }
  const ip = clientIp(req);
  const wait = signupLockedFor(ip);
  if (wait) {
    return NextResponse.json(
      { error: `Too many new accounts from this network. Try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }
  let username = "";
  let secret = "";
  try {
    const body = (await req.json()) as { username?: unknown; password?: unknown };
    username = String(body.username ?? "").trim().slice(0, 64);
    secret = String(body.password ?? "").slice(0, 256);
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (secret.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json({ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` }, { status: 400 });
  }
  try {
    const user = await createMember(username, hashPassword(secret));
    recordSignup(ip);
    (await cookies()).set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions());
    return NextResponse.json({ ok: true, username: user.username });
  } catch (err) {
    if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
