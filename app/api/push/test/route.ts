import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { pushConfigured, sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Sends a sample notification to every subscribed device, so you can check push works end to end. */
export async function POST() {
  const denied = await requireOwner();
  if (denied) return denied;
  if (!pushConfigured()) {
    return NextResponse.json({ error: "Push isn't set up yet. Run `npm run vapid` and add the keys to .env.local." }, { status: 503 });
  }
  const result = await sendPush({
    title: "Tidewatch test alert",
    body: "Push notifications are working. You'll get alerts like this when a whale opens, closes or places limit orders.",
    tag: "test",
    url: "/alerts",
  });
  return NextResponse.json(result);
}
