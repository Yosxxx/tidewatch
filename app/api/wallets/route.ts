import { NextResponse } from "next/server";
import { addWallet, listWallets } from "@/lib/store";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await listWallets());
}

export async function POST(req: Request) {
  try {
    const wallet = await addWallet(await req.json());
    return NextResponse.json(wallet, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
