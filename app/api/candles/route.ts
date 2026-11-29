import { NextResponse } from "next/server";
import { CANDLE_INTERVALS, getCandles, type CandleInterval } from "@/lib/hyperliquid";

export const dynamic = "force-dynamic";

const COIN_RE = /^[A-Za-z0-9]+(:[A-Za-z0-9]+)?$/;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const coin = url.searchParams.get("coin") ?? "";
  const interval = (url.searchParams.get("interval") ?? "1h") as CandleInterval;
  if (!COIN_RE.test(coin)) return NextResponse.json({ error: "Invalid coin." }, { status: 400 });
  if (!(interval in CANDLE_INTERVALS)) return NextResponse.json({ error: "Invalid interval." }, { status: 400 });
  try {
    return NextResponse.json(await getCandles(coin, interval));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
