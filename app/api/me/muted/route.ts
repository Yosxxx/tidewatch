import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { setMuted } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Save the signed-in user's muted wallets ({ muted: string[] }), so push follows them too. */
export async function PUT(req: Request) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  try {
    const { muted } = (await req.json()) as { muted?: unknown };
    return NextResponse.json({ muted: await setMuted(session.username, muted) });
  } catch (err) {
    return errorResponse(err);
  }
}
