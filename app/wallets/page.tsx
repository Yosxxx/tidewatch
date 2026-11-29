import type { Metadata } from "next";
import { WalletManager, type WalletRow } from "@/components/wallet-manager";
import { getSnapshots } from "@/lib/data";
import { RISK_DISTANCE, walletStats } from "@/lib/metrics";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Wallets" };

export default async function WalletsPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const [{ add }, snapshots] = await Promise.all([searchParams, getSnapshots()]);
  const rows: WalletRow[] = snapshots.map((s) => {
    const st = walletStats(s);
    return {
      wallet: s.wallet,
      positions: st.positions.length,
      notional: st.notional,
      equity: st.equity,
      pnl: st.pnl,
      risky: st.minLiqDistance !== null && st.minLiqDistance < RISK_DISTANCE,
      error: s.error,
    };
  });
  return <WalletManager rows={rows} openAdd={add === "1"} />;
}
