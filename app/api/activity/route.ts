import { NextResponse } from "next/server";
import { getActivity } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Recent whale events across tracked wallets. Polled by the in-app toaster. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Math.min(400, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const address = url.searchParams.get("address") ?? undefined;
  return NextResponse.json(await getActivity({ address, limit }));
}
