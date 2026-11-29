import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { addWallet, listWallets, reorderWallets } from "@/lib/store";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await listWallets());
}

export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    const wallet = await addWallet(await req.json());
    return NextResponse.json(wallet, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Reorder the wallets: { order: ["0x…", "0x…", …] } with every tracked address once. Owner only. */
export async function PUT(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    const { order } = (await req.json()) as { order?: unknown };
    return NextResponse.json(await reorderWallets(order));
  } catch (err) {
    return errorResponse(err);
  }
}
