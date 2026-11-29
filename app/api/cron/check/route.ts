import { NextResponse } from "next/server";
import { pushConfigured } from "@/lib/push";
import { runPoll } from "@/lib/poller";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called every minute by an external cron (cron-job.org) — or by Vercel Cron — to check the whales
 * and send push alerts. Protected by CRON_SECRET, sent as "Authorization: Bearer <secret>" or ?key=<secret>.
 * Add ?dry=1 to see what it would send without sending or saving anything.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return NextResponse.json({ error: "CRON_SECRET isn't set on the server." }, { status: 503 });
  }
  const url = new URL(req.url);
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("key");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const dry = url.searchParams.has("dry");
  if (!dry && !pushConfigured()) {
    return NextResponse.json({ error: "Push isn't set up on the server (VAPID keys are missing)." }, { status: 503 });
  }
  try {
    return NextResponse.json(await runPoll({ dry }));
  } catch (err) {
    console.error("[cron] check failed", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
