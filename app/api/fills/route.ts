import { NextResponse } from "next/server";
import { getUserFills } from "@/lib/hyperliquid";
import { ADDRESS_RE } from "@/lib/store";
import type { FillPoint } from "@/lib/types";

export const dynamic = "force-dynamic";

/** A wallet's recent fills on one coin — used to mark the whale's trades on the chart. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const address = url.searchParams.get("address") ?? "";
  const coin = url.searchParams.get("coin") ?? "";
  if (!ADDRESS_RE.test(address) || !coin) return NextResponse.json({ error: "address and coin are required." }, { status: 400 });
  try {
    const fills = (await getUserFills(address.toLowerCase()))
      .filter((f) => f.coin === coin)
      .map(
        (f): FillPoint => ({
          time: f.time,
          px: Number(f.px),
          sz: Number(f.sz),
          side: f.side === "B" ? "buy" : "sell",
          dir: f.dir,
          closedPnl: Number(f.closedPnl),
        }),
      )
      .sort((a, b) => a.time - b.time);
    return NextResponse.json(fills);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
