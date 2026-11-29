import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { listSubscriptions, removeSubscription, saveSubscription } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Any signed-in user (owner or member) can turn on push for this device. */
export async function POST(req: Request) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  try {
    await saveSubscription(await req.json(), session.username);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Turn push off for a device. Only its own account (or an owner) can remove it. */
export async function DELETE(req: Request) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  try {
    const { endpoint } = (await req.json()) as { endpoint?: string };
    const sub = endpoint ? (await listSubscriptions()).find((s) => s.endpoint === endpoint) : undefined;
    if (sub && (sub.username === session.username || session.role === "owner")) await removeSubscription(sub.endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
