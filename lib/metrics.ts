import type { Position, WalletSnapshot } from "./types";

export const RISK_DISTANCE = 0.1; // flag positions within 10% of liquidation

export function liqDistance(p: Position): number | null {
  if (p.liquidationPx == null || !p.markPx) return null;
  return Math.abs(p.liquidationPx - p.markPx) / p.markPx;
}

export function walletStats(s: WalletSnapshot) {
  const all = [s.core, ...s.builders];
  const positions = all.flatMap((a) => a.positions);
  const notional = all.reduce((x, a) => x + a.notional, 0);
  const equity = all.reduce((x, a) => x + a.accountValue, 0);
  const pnl = positions.reduce((x, p) => x + p.unrealizedPnl, 0);
  const dists = positions.map(liqDistance).filter((d): d is number => d !== null);
  return {
    positions,
    notional,
    equity,
    pnl,
    effLeverage: equity > 0 ? notional / equity : 0,
    minLiqDistance: dists.length ? Math.min(...dists) : null,
  };
}

export function accountPnl(positions: Position[]) {
  return positions.reduce((x, p) => x + p.unrealizedPnl, 0);
}
