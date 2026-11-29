import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { pushConfigured, sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Sends a sample notification to your own devices, so you can check push works end to end. */
export async function POST() {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  if (!pushConfigured()) {
    return NextResponse.json({ error: "Push isn't set up on the server yet (VAPID keys are missing)." }, { status: 503 });
  }
  const mine = (sub: { username?: string }) => sub.username === session.username || (!sub.username && session.role === "owner");
  const result = await sendPush(
    {
      title: "Tidewatch test alert",
      body: "Push notifications are working. You'll get alerts like this when a whale opens, closes or places limit orders.",
      tag: "test",
      url: "/alerts",
    },
    mine,
  );
  return NextResponse.json(result);
}
