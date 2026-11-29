import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  authConfigured,
  checkCredentials,
  clientIp,
  createSessionToken,
  loginLockedFor,
  recordLoginFailure,
  recordLoginSuccess,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!authConfigured()) {
    return NextResponse.json({ error: "Sign-in isn't set up on the server (JWT_SECRET is missing)." }, { status: 503 });
  }
  const ip = clientIp(req);
  const wait = loginLockedFor(ip);
  if (wait) {
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }
  let username = "";
  let password = "";
  try {
    const body = (await req.json()) as { username?: unknown; password?: unknown };
    username = String(body.username ?? "").slice(0, 64);
    password = String(body.password ?? "").slice(0, 256);
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const user = await checkCredentials(username, password);
  if (!user) {
    recordLoginFailure(ip);
    return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  }
  recordLoginSuccess(ip);
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions());
  return NextResponse.json({ ok: true, username: user.username });
}
