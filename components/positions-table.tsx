"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { coinLabel, pct, signedUsd, size, usd } from "@/lib/format";
import { liqDistance, RISK_DISTANCE } from "@/lib/metrics";
import type { Position } from "@/lib/types";
import { CoinIcon } from "./coin-icon";
import { PositionChartPanel, PositionChartSheet } from "./position-chart";
import { PriceTrack, PriceTrackLegend } from "./price-track";
import { Card, cn, SidePill } from "./ui";

// Desktop column widths: the price track (entry · mark · liquidation) gets the widest column.
const COLS = "grid-cols-[minmax(140px,1.4fr)_84px_minmax(72px,0.9fr)_minmax(80px,0.9fr)_minmax(280px,3.2fr)_minmax(100px,1.1fr)_16px]";

/**
 * Positions as a table (desktop) or cards (phones).
 * Desktop: select a row to open its chart right underneath. Phones: "View chart" opens a bottom sheet.
 */
export function PositionsTable({ positions, address, walletName }: { positions: Position[]; address: string; walletName: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Position | null>(null);
  if (!positions.length) return <Card className="px-6 py-10 text-center text-sm text-fg-2">No open positions right now.</Card>;

  return (
    <>
      {/* Desktop */}
      <Card className="hidden overflow-x-auto p-2 md:block">
        <div className="min-w-[860px]">
        <div className={cn("grid items-center gap-3 px-5 py-3 text-xs text-fg-3", COLS)}>
          <span>Asset</span>
          <span>Side</span>
          <span className="text-right">Size</span>
          <span className="text-right">Value</span>
          <span className="flex items-center gap-4 px-2">
            Price
            <PriceTrackLegend />
          </span>
          <span className="text-right">Unrealized PnL</span>
          <span />
        </div>
        {positions.map((p) => {
          const c = coinLabel(p.coin);
          const tone = p.unrealizedPnl >= 0 ? "text-long" : "text-short";
          const isOpen = open === p.coin;
          return (
            <Fragment key={p.coin}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`${isOpen ? "Hide" : "Show"} ${c} chart`}
                onClick={() => setOpen(isOpen ? null : p.coin)}
                className={cn(
                  "grid w-full items-center gap-3 px-5 py-[18px] text-left transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-fg-3",
                  COLS,
                  isOpen ? "rounded-t-[14px] bg-hover" : "rounded-[14px]",
                )}
              >
                <span className="flex items-center gap-3">
                  <CoinIcon coin={p.coin} size={32} />
                  <span className="flex flex-col">
                    <span className="text-[17px] font-semibold leading-6">{c}</span>
                    <span className="text-xs text-fg-3">
                      {p.dex || "Perp"} · {p.leverage}× {p.marginMode}
                    </span>
                  </span>
                </span>
                <span>
                  <SidePill side={p.size >= 0 ? "long" : "short"} />
                </span>
                <span className="num text-right text-[15px]">{size(p.size)}</span>
                <span className="num text-right text-[15px]">{usd(p.value)}</span>
                <span className="px-2">
                  <PriceTrack p={p} />
                </span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className={cn("num text-[15px]", tone)}>{signedUsd(p.unrealizedPnl)}</span>
                  <span className={cn("text-xs", tone)}>{pct(p.roe)} ROE</span>
                </span>
                <ChevronDown className={cn("size-4 text-fg-3 transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="rounded-b-[14px] bg-hover px-6 pb-6 pt-5">
                  <PositionChartPanel position={p} address={address} />
                </div>
              )}
            </Fragment>
          );
        })}
        </div>
      </Card>

      {/* Phones */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {positions.map((p) => {
          const c = coinLabel(p.coin);
          const tone = p.unrealizedPnl >= 0 ? "text-long" : "text-short";
          const d = liqDistance(p);
          return (
            <Card key={p.coin} className="p-0">
              <button type="button" onClick={() => setSheet(p)} className="flex w-full flex-col gap-3.5 rounded-[20px] p-4 text-left transition-colors active:bg-hover">
                <span className="flex w-full items-center gap-3">
                  <CoinIcon coin={p.coin} size={36} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[17px] font-semibold">{c}</span>
                      <SidePill side={p.size >= 0 ? "long" : "short"} />
                    </span>
                    <span className="num truncate text-[13px] text-fg-3">
                      {size(p.size)} {c} · {p.leverage}× {p.marginMode}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-0.5">
                    <span className={cn("num text-[15px]", tone)}>{signedUsd(p.unrealizedPnl)}</span>
                    <span className={cn("text-xs", tone)}>{pct(p.roe)} ROE</span>
                  </span>
                </span>
                <span className="flex w-full flex-col gap-2 px-1">
                  <PriceTrack p={p} compact />
                  <PriceTrackLegend />
                </span>
                <span className="flex w-full items-center justify-between border-t border-line-subtle pt-3">
                  <span className={cn("text-xs", d !== null && d < RISK_DISTANCE ? "text-warn" : "text-fg-3")}>
                    {d === null ? "Covered by margin" : `Liquidation ${pct(d, 1, false)} away`}
                  </span>
                  <span className="flex items-center gap-1 text-[13px] font-medium text-blue">
                    View chart <ChevronRight className="size-3.5" />
                  </span>
                </span>
              </button>
            </Card>
          );
        })}
      </div>
      {sheet && <PositionChartSheet position={sheet} address={address} walletName={walletName} onClose={() => setSheet(null)} />}
    </>
  );
}
