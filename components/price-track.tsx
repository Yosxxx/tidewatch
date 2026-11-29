import { pct, price } from "@/lib/format";
import { liqDistance, RISK_DISTANCE } from "@/lib/metrics";
import type { Position } from "@/lib/types";
import { cn } from "./ui";

/**
 * Where everything sits along the bar (0..1). Entry and mark always get room; a liquidation price far
 * away is pinned to the end of the bar after a dashed break, so it can't squash entry and mark together.
 */
function layout(p: Position) {
  const mid = (p.entryPx + p.markPx) / 2;
  let lo = Math.min(p.entryPx, p.markPx);
  let hi = Math.max(p.entryPx, p.markPx);
  const minSpan = mid * 0.02; // tiny moves still show as two separate marks
  if (hi - lo < minSpan) {
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const span = hi - lo;
  const liq = p.liquidationPx;
  const linear = (a: number, b: number, from: number, to: number) => (v: number) => from + ((v - a) / (b - a)) * (to - from);

  if (liq === null) {
    const at = linear(lo - span * 0.2, hi + span * 0.2, 0, 1);
    return { at, liqAt: null, brk: null };
  }
  const gap = liq > hi ? liq - hi : lo - liq;
  if (gap <= span * 2.5) {
    const a = Math.min(lo, liq);
    const b = Math.max(hi, liq);
    const pad = (b - a) * 0.06;
    const at = linear(a - pad, b + pad, 0, 1);
    return { at, liqAt: at(liq), brk: null };
  }
  // Far away: entry/mark use most of the bar, then a break, then the liquidation tick near the end.
  if (liq > hi) {
    return { at: linear(lo - span * 0.15, hi + span * 0.15, 0, 0.76), liqAt: 0.96, brk: [0.8, 0.9] as const };
  }
  return { at: linear(lo - span * 0.15, hi + span * 0.15, 0.24, 1), liqAt: 0.04, brk: [0.1, 0.2] as const };
}

/**
 * One bar that shows where the mark price sits relative to entry and liquidation.
 * The segment from entry to mark is green when the move helps the position, red when it hurts.
 * Mark = dot (label above), entry = blue tick, liquidation = amber tick (labels below when there's room).
 * `compact` drops the "Mark / Entry / Liq" prefixes for phones (a legend explains the marks there).
 */
export function PriceTrack({ p, compact = false }: { p: Position; compact?: boolean }) {
  const liq = p.liquidationPx;
  const { at, liqAt: l, brk } = layout(p);
  const e = at(p.entryPx);
  const m = at(p.markPx);
  const profit = (p.markPx - p.entryPx) * Math.sign(p.size) >= 0;
  const move = (p.markPx - p.entryPx) / p.entryPx;
  const d = liqDistance(p);
  const risky = d !== null && d < RISK_DISTANCE;

  // Liquidation label goes below with entry unless they'd overlap; then above, unless mark is there too.
  const near = compact ? 0.32 : 0.28;
  const liqRow = l === null ? null : Math.abs(l - e) >= near || Math.abs(l - m) < near ? "below" : "above";

  const summary = `Entry ${price(p.entryPx)}, mark ${price(p.markPx)} (${pct(move, 2)} from entry)${
    liq !== null ? `, liquidation ${price(liq)}` : ", no liquidation price"
  }`;

  return (
    <div className="w-full select-none" role="img" aria-label={summary} title={summary}>
      <div className="relative h-5">
        <Label at={m} className="text-fg">
          {!compact && <span className="text-fg-3">Mark </span>}
          {price(p.markPx)}
        </Label>
        {liqRow === "above" && (
          <Label at={l!} className={risky ? "text-warn" : "text-fg-3"}>
            {!compact && "Liq "}
            {price(liq!)}
          </Label>
        )}
        {liq === null && (
          <span className={cn("absolute top-0 text-xs leading-5 text-fg-3", m < 0.5 ? "right-0" : "left-0")}>
            {compact ? "No liq." : "No liquidation"}
          </span>
        )}
      </div>
      <div className="relative my-1.5 h-1.5">
        {brk ? (
          <>
            <span className="absolute inset-y-0 left-0 rounded-full bg-line" style={{ width: `${brk[0] * 100}%` }} />
            <span
              className="absolute top-1/2 border-t-2 border-dashed border-line"
              style={{ left: `${brk[0] * 100 + 1}%`, width: `${(brk[1] - brk[0]) * 100 - 2}%` }}
            />
            <span className="absolute inset-y-0 right-0 rounded-full bg-line" style={{ left: `${brk[1] * 100}%` }} />
          </>
        ) : (
          <span className="absolute inset-0 rounded-full bg-line" />
        )}
        <span
          className={cn("absolute inset-y-0 rounded-full", profit ? "bg-long" : "bg-short")}
          style={{ left: `${Math.min(e, m) * 100}%`, width: `${Math.abs(m - e) * 100}%` }}
        />
        <span className="absolute -top-[5px] h-4 w-0.5 -translate-x-1/2 rounded-full bg-blue" style={{ left: `${e * 100}%` }} />
        {l !== null && (
          <span className="absolute -top-[5px] h-4 w-0.5 -translate-x-1/2 rounded-full bg-warn" style={{ left: `${l * 100}%` }} />
        )}
        <span
          className="absolute -top-1 size-3.5 -translate-x-1/2 rounded-full border-[3px] border-bg bg-fg"
          style={{ left: `${m * 100}%` }}
        />
      </div>
      <div className="relative h-5">
        <Label at={e} className="text-blue">
          {!compact && "Entry "}
          {price(p.entryPx)}
        </Label>
        {liqRow === "below" && (
          <Label at={l!} className={risky ? "text-warn" : "text-fg-3"}>
            {!compact && "Liq "}
            {price(liq!)}
          </Label>
        )}
      </div>
    </div>
  );
}

/** A label pinned to a point on the bar: centered, or edge-aligned near the ends so it never spills out. */
function Label({ at, className, children }: { at: number; className?: string; children: React.ReactNode }) {
  const align = at < 0.14 ? "translate-x-0" : at > 0.86 ? "-translate-x-full" : "-translate-x-1/2";
  return (
    <span className={cn("num absolute top-0 whitespace-nowrap text-xs leading-5", align, className)} style={{ left: `${at * 100}%` }}>
      {children}
    </span>
  );
}

/** Legend for the marks on the bar. */
export function PriceTrackLegend() {
  return (
    <span className="flex items-center gap-3 text-[11px] text-fg-3">
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-fg" />
        Mark
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-0.5 rounded-full bg-blue" />
        Entry
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-0.5 rounded-full bg-warn" />
        Liquidation
      </span>
    </span>
  );
}
