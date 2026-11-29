import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { removeWallet, updateWallet } from "@/lib/store";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ address: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    const { address } = await params;
    return NextResponse.json(await updateWallet(address, await req.json()));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireOwner();
  if (denied) return denied;
  try {
    const { address } = await params;
    await removeWallet(address);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
