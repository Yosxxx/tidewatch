import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { removeSubscription, saveSubscription } from "@/lib/store";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    await saveSubscription(await req.json());
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    const { endpoint } = (await req.json()) as { endpoint?: string };
    if (endpoint) await removeSubscription(endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
