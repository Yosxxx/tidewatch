"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  LineStyle,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle, CandleInterval } from "@/lib/hyperliquid";
import { coinLabel, localDate, pct, price, signedUsd, size as fmtSize, toLocalWallClock } from "@/lib/format";
import { liqDistance } from "@/lib/metrics";
import type { FillPoint, Position } from "@/lib/types";
import { CoinIcon } from "./coin-icon";
import { cn } from "./ui";
import { lockPageScroll } from "./scroll-lock";
import { WalletName } from "./address";

const INTERVALS: { key: CandleInterval; label: string; ms: number }[] = [
  { key: "15m", label: "15m", ms: 15 * 60_000 },
  { key: "1h", label: "1H", ms: 3600_000 },
  { key: "4h", label: "4H", ms: 4 * 3600_000 },
  { key: "1d", label: "1D", ms: 86_400_000 },
];

// Tidewatch v2 palette
const C = { text: "#6e6e6e", grid: "#1c1c1c", line: "#262626", long: "#4ade80", short: "#f87171", entry: "#93c5fd", liq: "#fbbf24" };

/** Liquidation further than this from the price is shown as a pill instead of stretching the chart. */
const LIQ_IN_VIEW = 0.15;

function precisionFor(px: number) {
  const a = Math.abs(px);
  return a >= 10_000 ? 0 : a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 5 : 7;
}

type TradeGroup = { open: boolean; side: "buy" | "sell"; sz: number; avgPx: number; pnl: number; time: number };

/** Merge consecutive fills with the same direction (within 2h) into the trades a person would describe. */
function groupTrades(fills: FillPoint[]): TradeGroup[] {
  const out: TradeGroup[] = [];
  for (const f of fills) {
    const open = f.dir.startsWith("Open");
    const last = out[out.length - 1];
    if (last && last.open === open && last.side === f.side && f.time - last.time < 2 * 3600_000) {
      last.avgPx = (last.avgPx * last.sz + f.px * f.sz) / (last.sz + f.sz);
      last.sz += f.sz;
      last.pnl += f.closedPnl;
      last.time = f.time;
    } else out.push({ open, side: f.side, sz: f.sz, avgPx: f.px, pnl: f.closedPnl, time: f.time });
  }
  return out;
}

function useChartData(coin: string, address: string, interval: CandleInterval) {
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [fills, setFills] = useState<FillPoint[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    setCandles(null);
    setError(undefined);
    fetch(`/api/candles?coin=${encodeURIComponent(coin)}&interval=${interval}`)
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json()).error || "Couldn't load the chart"))))
      .then((d: Candle[]) => !cancelled && setCandles(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [coin, interval]);
  useEffect(() => {
    fetch(`/api/fills?address=${address}&coin=${encodeURIComponent(coin)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setFills)
      .catch(() => setFills([]));
  }, [address, coin]);
  return { candles, fills, error };
}

/** Timeframe tabs, legend, candle chart with the whale's trades, and a short trade summary. */
export function PositionChartPanel({ position: p, address, compact }: { position: Position; address: string; compact?: boolean }) {
  const [interval, setTimeframe] = useState<CandleInterval>("1h");
  const { candles, fills, error } = useChartData(p.coin, address, interval);
  const c = coinLabel(p.coin);
  const d = liqDistance(p);
  const liqAbove = p.liquidationPx !== null && p.liquidationPx > p.markPx;
  const groups = useMemo(() => (fills ? groupTrades(fills) : []), [fills]);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={cn("flex rounded-[10px] bg-bg p-[3px]", compact && "w-full")}>
          {INTERVALS.map((i) => (
            <button
              key={i.key}
              type="button"
              onClick={() => setTimeframe(i.key)}
              className={cn(
                "num rounded-[7px] px-3 py-1.5 text-[13px] transition-colors",
                compact && "flex-1",
                interval === i.key ? "bg-muted text-fg" : "text-fg-3 hover:text-fg",
              )}
            >
              {i.label}
            </button>
          ))}
        </div>
        {(
          <div className={cn("flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-fg-2", compact && "w-full gap-x-4 text-fg-3")}>
            {!compact && <Legend color={C.entry} label={`Entry ${price(p.entryPx)}`} />}
            {!compact && <Legend color="#a1a1a1" label={`Mark ${price(p.markPx)}`} />}
            <span className="flex items-center gap-1.5"><span className="text-[9px] text-long">▲</span>Biggest buys</span>
            <span className="flex items-center gap-1.5"><span className="text-[9px] text-short">▼</span>Biggest sells</span>
          </div>
        )}
      </div>

      <div className={cn("relative overflow-hidden rounded-2xl", compact ? "h-[240px]" : "h-[340px] md:h-[360px]")}>
        {candles && candles.length > 0 && (
          <Chart candles={candles} fills={fills ?? []} position={p} stepMs={INTERVALS.find((i) => i.key === interval)!.ms} shortLabels={compact} />
        )}
        {p.liquidationPx !== null && d !== null && d >= LIQ_IN_VIEW && (
          <span className="pointer-events-none absolute left-3 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-xs text-warn">
            {liqAbove ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
            Liquidation {price(p.liquidationPx)} · {pct(d, 1, false)} {liqAbove ? "above" : "below"}
          </span>
        )}
        {!candles && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-fg-3">Loading {c} chart…</div>}
        {error && <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-short">{error}</div>}
        {candles && candles.length === 0 && <div className="absolute inset-0 flex items-center justify-center text-sm text-fg-3">No price history for this market.</div>}
      </div>

      <div className={cn("grid gap-3", compact ? "grid-cols-1 gap-0 overflow-hidden rounded-[14px] bg-bg" : "md:grid-cols-3")}>
        {groups.slice(-2).map((g) => {
          const label = g.open ? "Opened" : g.pnl >= 0 ? "Took profit" : "Cut loss";
          const verb = g.side === "buy" ? "Bought" : "Sold";
          return (
            <TradeCard
              key={g.time}
              compact={compact}
              title={`${localDate(g.time)} · ${label}`}
              body={`${verb} ${fmtSize(g.sz)} ${c} @ ${price(g.avgPx)}${g.open ? "" : ` · ${signedUsd(g.pnl)}`}`}
              tone={g.open ? (g.side === "sell" ? "text-short" : "text-long") : g.pnl >= 0 ? "text-long" : "text-short"}
            />
          );
        })}
        {!compact && (
          <TradeCard
            title="Still open"
            body={`${fmtSize(p.size)} ${c} ${p.size < 0 ? "short" : "long"} · ${signedUsd(p.unrealizedPnl)} unrealized`}
            tone="text-fg"
          />
        )}
        {fills && groups.length === 0 && (
          <p className="text-sm text-fg-3 md:col-span-2">No recent trades on {c}: this position was opened before the available history.</p>
        )}
      </div>
    </div>
  );
}

function TradeCard({ title, body, tone, compact }: { title: string; body: string; tone: string; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-1", compact ? "border-b border-line-subtle px-3.5 py-3 last:border-0" : "rounded-xl bg-bg px-4 py-3")}>
      <span className="text-xs text-fg-3">{title}</span>
      <span className={cn("text-sm", compact && "num text-[13px]", tone)}>{body}</span>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="inline-block w-3.5 border-t-[1.5px] border-dashed" style={{ borderColor: color }} />
      {label}
    </span>
  );
}

/** Phone: the chart opens as a bottom sheet over the wallet page. */
export function PositionChartSheet({
  position: p,
  address,
  walletName,
  onClose,
}: {
  position: Position;
  address: string;
  walletName: string;
  onClose: () => void;
}) {
  const c = coinLabel(p.coin);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Freeze the page behind (iOS-safe); separate effect so a new onClose doesn't unlock/relock.
  useEffect(() => lockPageScroll(), []);
  return (
    <div className="fixed inset-0 z-50 flex touch-none items-end overscroll-none bg-black/60" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${walletName} ${c} chart`}
        onMouseDown={(e) => e.stopPropagation()}
        className="no-scrollbar max-h-[92dvh] w-full touch-pan-y overflow-y-auto overscroll-contain rounded-t-[28px] border border-line-subtle bg-card px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2.5"
      >
        <div className="mx-auto mb-4 h-[5px] w-10 rounded-full bg-line" />
        <div className="mb-4 flex items-center gap-3">
          <CoinIcon coin={p.coin} size={36} />
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-semibold">
              <WalletName name={walletName} address={address} /> · {c} {p.size < 0 ? "short" : "long"}
            </div>
            <div className="num text-[13px] text-fg-3">
              {fmtSize(p.size)} {c} · {p.leverage}× {p.marginMode}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="inline-flex size-9 items-center justify-center rounded-full bg-muted text-fg-2">
            <X className="size-4" />
          </button>
        </div>
        <div className="mb-4 grid grid-cols-3 gap-2">
          {[
            ["Entry", price(p.entryPx), "text-blue"],
            ["Mark", price(p.markPx), "text-fg"],
            ["PnL", signedUsd(p.unrealizedPnl), p.unrealizedPnl >= 0 ? "text-long" : "text-short"],
          ].map(([l, v, t]) => (
            <div key={l} className="rounded-xl bg-bg px-3 py-2.5">
              <div className="text-xs text-fg-3">{l}</div>
              <div className={cn("num text-[13px]", t)}>{v}</div>
            </div>
          ))}
        </div>
        <PositionChartPanel position={p} address={address} compact />
      </div>
    </div>
  );
}

function Chart({
  candles,
  fills,
  position: p,
  stepMs,
  shortLabels,
}: {
  candles: Candle[];
  fills: FillPoint[];
  position: Position;
  stepMs: number;
  /** Small charts: "B 25" instead of "Bought 25 BTC" so markers don't overlap. */
  shortLabels?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const font = getComputedStyle(document.body).getPropertyValue("--font-mono") || "monospace";
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.text, fontFamily: font, fontSize: 11, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: C.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: stepMs < 86_400_000, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
      // The chart owns every touch on it: drag sideways to pan time, up/down to move the price, pinch to zoom,
      // drag the price axis to stretch it. (Swipe outside the chart to scroll the sheet.)
      handleScale: { pinch: true, mouseWheel: true, axisPressedMouseMove: true },
      handleScroll: { horzTouchDrag: true, vertTouchDrag: true, mouseWheel: true, pressedMouseMove: true },
    });
    // Phones: keep two-finger pinches on the chart instead of zooming the whole page.
    // (touch-action on the element handles most browsers; iOS Safari also needs its gesture events cancelled.)
    const stopPageZoom = (e: Event) => e.preventDefault();
    const stopMultiTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) el.addEventListener(type, stopPageZoom);
    el.addEventListener("touchmove", stopMultiTouch, { passive: false });
    const precision = precisionFor(candles[candles.length - 1].close);
    const series = chart.addSeries(CandlestickSeries, {
      upColor: C.long,
      downColor: C.short,
      wickUpColor: C.long,
      wickDownColor: C.short,
      borderVisible: false,
      priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision },
    });
    // lightweight-charts renders timestamps as UTC; shift them so the axis shows the viewer's local time.
    series.setData(candles.map((k) => ({ time: (toLocalWallClock(k.time) / 1000) as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close })));

    series.createPriceLine({ price: p.entryPx, color: C.entry, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Entry" });
    const d = liqDistance(p);
    if (p.liquidationPx && d !== null && d < LIQ_IN_VIEW) {
      series.createPriceLine({ price: p.liquidationPx, color: C.liq, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Liq." });
    }

    // Simple markers: one per candle for the whale's NET buying or selling, and only the biggest ones,
    // so busy traders (market makers buy and sell every candle) don't bury the chart. Bigger trade = bigger arrow.
    // Only the single biggest gets a label, and only on the big desktop chart.
    const c = coinLabel(p.coin);
    const first = candles[0].time;
    const net = new Map<number, number>(); // candle time → signed size (+ bought, − sold)
    for (const f of fills) {
      if (f.time < first) continue;
      const t = Math.floor(f.time / stepMs) * stepMs;
      net.set(t, (net.get(t) ?? 0) + (f.side === "buy" ? f.sz : -f.sz));
    }
    const ranked = [...net].filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const biggest = Math.abs(ranked[0]?.[1] ?? 0);
    const kept = ranked.slice(0, shortLabels ? 6 : 12).filter(([, v]) => Math.abs(v) >= biggest * 0.15);
    const labeled = new Set(shortLabels ? [] : kept.slice(0, 1).map(([t]) => t));
    const markers: SeriesMarker<Time>[] = kept
      .sort((a, b) => a[0] - b[0])
      .map(([t, v]) => ({
        time: (toLocalWallClock(t) / 1000) as UTCTimestamp,
        position: v > 0 ? "belowBar" : "aboveBar",
        shape: v > 0 ? "arrowUp" : "arrowDown",
        color: v > 0 ? C.long : C.short,
        size: 0.7 + 0.8 * Math.sqrt(Math.abs(v) / biggest),
        text: labeled.has(t) ? `${v > 0 ? "Bought" : "Sold"} ${fmtSize(Math.abs(v))} ${c}` : "",
      }));
    createSeriesMarkers(series, markers);

    // Keep the entry line in view (and the liquidation line when it's close).
    series.applyOptions({
      autoscaleInfoProvider: (base: () => { priceRange: { minValue: number; maxValue: number } } | null) => {
        const r = base();
        if (!r) return r;
        const extra = [p.entryPx, ...(p.liquidationPx && d !== null && d < LIQ_IN_VIEW ? [p.liquidationPx] : [])];
        return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, ...extra), maxValue: Math.max(r.priceRange.maxValue, ...extra) } };
      },
    });
    chart.timeScale().fitContent();
    return () => {
      for (const type of ["gesturestart", "gesturechange", "gestureend"]) el.removeEventListener(type, stopPageZoom);
      el.removeEventListener("touchmove", stopMultiTouch);
      chart.remove();
    };
  }, [candles, fills, p, stepMs, shortLabels]);

  return <div ref={ref} className="absolute inset-0 touch-none" />;
}

