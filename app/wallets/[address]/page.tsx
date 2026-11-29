import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { EventItem } from "@/components/event-item";
import { PositionsTable } from "@/components/positions-table";
import { Card, cn, SectionHeading, Summary, Tag, WalletAvatar } from "@/components/ui";
import { CopyAddress, WalletActions } from "@/components/wallet-actions";
import { isOwner } from "@/lib/auth";
import { getActivity, getSnapshot } from "@/lib/data";
import { pct, signedUsd, usd, walletLabel } from "@/lib/format";
import { WalletName } from "@/components/address";
import { accountPnl, RISK_DISTANCE, walletStats } from "@/lib/metrics";
import { listWallets } from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ address: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address } = await params;
  const w = (await listWallets()).find((x) => x.address === address.toLowerCase());
  return { title: w ? walletLabel(w) : "Wallet" };
}

export default async function WalletPage({ params }: Props) {
  const { address } = await params;
  const wallet = (await listWallets()).find((w) => w.address === address.toLowerCase());
  if (!wallet) notFound();
  const [snap, activity, owner] = await Promise.all([getSnapshot(wallet), getActivity({ address: wallet.address, limit: 40 }), isOwner()]);
  const st = walletStats(snap);
  const core = snap.core;
  const corePnl = accountPnl(core.positions);
  const coreLev = core.accountValue > 0 ? core.notional / core.accountValue : 0;
  const risky = st.minLiqDistance !== null && st.minLiqDistance < RISK_DISTANCE;
  const builderPositions = snap.builders.reduce((a, b) => a + b.positions.length, 0);
  const notable = activity.filter((e) => e.notable);
  const recent = (notable.length ? notable : activity).slice(0, 6);

  return (
    <>
      <AutoRefresh seconds={30} />
      <nav className="flex items-center gap-2 pt-5 text-sm md:pt-14">
        <Link href="/" className="inline-flex items-center gap-1.5 text-fg-2 hover:text-fg">
          <ChevronLeft className="size-4" /> All wallets
        </Link>
        <span className="hidden text-fg-3 md:inline">/</span>
        <WalletName name={wallet.name} address={wallet.address} className="hidden md:inline" />
      </nav>

      <section className="flex items-center gap-4 py-6 md:justify-between md:gap-6 md:pb-10 md:pt-8">
        <div className="flex min-w-0 items-center gap-4 md:gap-5">
          <span className="hidden md:block">
            <WalletAvatar color={wallet.color} address={wallet.address} size={64} />
          </span>
          <span className="md:hidden">
            <WalletAvatar color={wallet.color} address={wallet.address} size={56} />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[28px] font-medium leading-9 tracking-[-0.02em] md:text-[40px] md:leading-[48px] md:tracking-[-0.025em]"><WalletName name={wallet.name} address={wallet.address} /></h1>
              {risky && <Tag tone="warn" className="px-2.5 py-1 text-xs">At risk · {pct(st.minLiqDistance!, 1, false)} to liquidation</Tag>}
            </div>
            <CopyAddress address={wallet.address} />
          </div>
        </div>
        {owner && (
        <div className="ml-auto shrink-0">
          <WalletActions
            wallet={wallet}
            summary={[
              { label: "Positions", value: String(st.positions.length) },
              { label: "Notional", value: usd(st.notional) },
              { label: "Alerts", value: wallet.alerts ? "On" : "Off" },
            ]}
          />
        </div>
        )}
      </section>

      {snap.error && <Card className="mb-6 p-5 text-sm text-short">Couldn&apos;t load positions: {snap.error}</Card>}

      <Summary
        items={[
          { label: "Account value", value: usd(core.accountValue), note: `${usd(core.withdrawable)} withdrawable` },
          {
            label: "Open notional",
            value: usd(core.notional),
            note: builderPositions
              ? `${core.positions.length} positions · +${builderPositions} in builder markets`
              : `${core.positions.length} position${core.positions.length === 1 ? "" : "s"}`,
          },
          { label: "Leverage", value: `${coreLev.toFixed(1)}×`, note: "Notional ÷ account value", tone: coreLev > 15 ? "warn" : undefined },
          {
            label: "Unrealized PnL",
            value: signedUsd(corePnl),
            note: builderPositions ? "Main market only" : "Since entry",
            tone: corePnl >= 0 ? "long" : "short",
          },
        ]}
      />

      <SectionHeading title="Open positions" description="Hyperliquid's main market. Select a position to see it on the chart." />
      <PositionsTable positions={core.positions} address={wallet.address} walletName={walletLabel(wallet)} />

      {snap.builders.map((b) => {
        const pnl = accountPnl(b.positions);
        const mu = b.accountValue ? b.marginUsed / b.accountValue : 0;
        return (
          <div key={b.dex}>
            <SectionHeading
              title="Builder markets"
              description="Markets other teams deploy on Hyperliquid (HIP-3). They have their own margin account, so they're not in the totals above."
            >
              <Tag tone="limit" className="rounded-full px-2.5 py-1 text-[13px]">{b.dex}</Tag>
            </SectionHeading>
            <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
              {[
                ["Account value", usd(b.accountValue), ""],
                ["Open notional", usd(b.notional), ""],
                ["Margin used", pct(mu, 0, false), mu > 0.8 ? "text-warn" : ""],
                ["Unrealized PnL", signedUsd(pnl), pnl >= 0 ? "text-long" : "text-short"],
              ].map(([l, v, c]) => (
                <div key={l} className="flex flex-col gap-1.5 rounded-2xl border border-line-subtle px-4 py-3.5 md:px-5 md:py-4">
                  <span className="text-xs text-fg-2">{l}</span>
                  <span className={cn("num text-[15px]", c)}>{v}</span>
                </div>
              ))}
            </div>
            <PositionsTable positions={b.positions} address={wallet.address} walletName={walletLabel(wallet)} />
          </div>
        );
      })}

      <SectionHeading title="Recent activity" description="What this wallet did lately.">
        <Link href="/alerts" className="text-[13px] font-medium text-blue hover:underline">All activity →</Link>
      </SectionHeading>
      <Card className="p-1 md:p-2">
        {recent.length === 0 && <p className="px-4 py-8 text-center text-sm text-fg-2">No recent activity.</p>}
        {recent.map((e) => (
          <EventItem key={e.id} event={e} className="px-4 py-4 md:px-5" />
        ))}
      </Card>
    </>
  );
}
