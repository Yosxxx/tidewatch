import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { CoinIcon } from "@/components/coin-icon";
import { EventItem } from "@/components/event-item";
import { buttonClass, Card, cn, SectionHeading, Summary, Tag, WalletAvatar } from "@/components/ui";
import { isOwner } from "@/lib/auth";
import { getActivity, getSnapshots } from "@/lib/data";
import { coinLabel, hasCustomName, signedUsd, timeAgo, usd } from "@/lib/format";
import { ShortAddress, WalletName } from "@/components/address";
import { RISK_DISTANCE, walletStats } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [snapshots, activity, owner] = await Promise.all([getSnapshots(), getActivity({ limit: 60 }), isOwner()]);
  const stats = snapshots.map((s) => ({ s, ...walletStats(s) }));
  const positions = stats.flatMap((x) => x.positions);
  const notional = stats.reduce((a, x) => a + x.notional, 0);
  const equity = stats.reduce((a, x) => a + x.equity, 0);
  const pnl = stats.reduce((a, x) => a + x.pnl, 0);
  const shortNtl = positions.filter((p) => p.size < 0).reduce((a, p) => a + p.value, 0);
  const shortShare = notional ? shortNtl / notional : 0;
  const bearish = shortShare >= 0.5;
  const latest = activity.filter((e) => e.notable).slice(0, 4);

  // Net exposure per asset across every wallet and market
  const exposure = new Map<string, number>();
  for (const p of positions) exposure.set(p.coin, (exposure.get(p.coin) ?? 0) + (p.size < 0 ? -p.value : p.value));
  const rows = [...exposure.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const maxExp = Math.max(1, ...rows.map(([, v]) => Math.abs(v)));
  const top = rows[0] ? coinLabel(rows[0][0]) : null;

  // One plain-language line about the most recent close, if it happened today.
  const lastClose = activity.find((e) => e.type === "closed" && Date.now() - e.time < 24 * 3600_000);
  const n = snapshots.length;

  return (
    <>
      <AutoRefresh seconds={30} />
      <section className="flex flex-col gap-3 pb-7 pt-10 md:gap-4 md:pb-14 md:pt-24">
        <p className="text-[13px] font-medium text-fg-3">
          {n} wallet{n === 1 ? "" : "s"} · {positions.length} open position{positions.length === 1 ? "" : "s"}
        </p>
        <h1 className="text-[34px] font-medium leading-10 tracking-[-0.03em] md:text-6xl md:leading-[64px] md:tracking-[-0.035em]">
          {usd(notional, 1)} in open positions
        </h1>
        {n > 0 && (
          <p className="max-w-[620px] text-base leading-[26px] text-fg-2">
            {Math.round((bearish ? shortShare : 1 - shortShare) * 100)}% of it is betting on prices {bearish ? "falling" : "rising"}
            {top ? `, mostly on ${top === "BTC" ? "Bitcoin" : top}` : ""}.
            {lastClose &&
              ` ${lastClose.walletName} closed its ${coinLabel(lastClose.coin)} ${lastClose.side} ${timeAgo(lastClose.time)}.`}
          </p>
        )}
      </section>

      <Summary
        items={[
          { label: "Open notional", value: usd(notional), note: `Across ${positions.length} positions` },
          { label: "Account value", value: usd(equity), note: "Combined equity" },
          { label: "Unrealized PnL", value: signedUsd(pnl), note: "Since entry", tone: pnl >= 0 ? "long" : "short" },
          {
            label: "Net bias",
            value: `${Math.round((bearish ? shortShare : 1 - shortShare) * 100)}% ${bearish ? "short" : "long"}`,
            note: `${usd(shortNtl, 1)} short · ${usd(notional - shortNtl, 1)} long`,
            tone: bearish ? "short" : "long",
          },
        ]}
      />

      {latest.length > 0 && (
        <>
          <SectionHeading title="Latest activity" description="Opens, closes and limit orders as they happen.">
            <Link href="/alerts" className="text-[13px] font-medium text-blue hover:underline">
              <span className="hidden md:inline">View all activity →</span>
              <span className="md:hidden">See all</span>
            </Link>
          </SectionHeading>
          <Card className="p-1 md:p-2">
            {latest.map((e) => (
              <EventItem key={e.id} event={e} href={`/wallets/${e.address}`} className="px-4 py-4 md:px-5" />
            ))}
          </Card>
        </>
      )}

      <SectionHeading title="Wallets" description="Choose a wallet to see its positions and trades.">
        {owner && (
          <div className="hidden md:block">
            <Link href="/wallets" className={buttonClass("secondary")}>
              Manage wallets
            </Link>
          </div>
        )}
      </SectionHeading>

      {n === 0 ? (
        <Card className="px-6 py-14 text-center">
          <p className="text-fg-2">{owner ? "You're not following any wallets yet." : "No wallets are being tracked yet."}</p>
          {owner && (
            <Link href="/wallets?add=1" className={cn(buttonClass("primary"), "mt-5")}>
              <Plus className="size-4" /> Add your first wallet
            </Link>
          )}
        </Card>
      ) : (
        <Card className="p-1 md:p-2">
          {stats.map(({ s, notional: ntl, pnl: wpnl, effLeverage, minLiqDistance, positions: ps }, i) => {
            const risky = minLiqDistance !== null && minLiqDistance < RISK_DISTANCE;
            const close = ps.length === 0 ? activity.find((e) => e.address === s.wallet.address && e.type === "closed") : undefined;
            const pnlText = ps.length ? signedUsd(wpnl) : close?.realizedPnl !== undefined ? `Closed · ${signedUsd(close.realizedPnl)}` : "—";
            const pnlTone = ps.length ? (wpnl >= 0 ? "text-long" : "text-short") : close?.realizedPnl !== undefined ? (close.realizedPnl >= 0 ? "text-long" : "text-short") : "text-fg-3";
            return (
              <div key={s.wallet.address}>
                {i > 0 && <div className="mx-4 h-px bg-line-subtle md:mx-5" />}
                <Link
                  href={`/wallets/${s.wallet.address}`}
                  className="flex items-center gap-3.5 rounded-[14px] px-4 py-4 transition-colors hover:bg-hover md:gap-5 md:px-5 md:py-5"
                >
                  <WalletAvatar color={s.wallet.color} address={s.wallet.address} size={44} />
                  <div className="min-w-0 flex-1 md:w-[200px] md:flex-none">
                    <div className="flex items-center gap-2">
                      <WalletName name={s.wallet.name} address={s.wallet.address} className="truncate text-[17px] font-semibold tracking-[-0.01em]" />
                      {risky && <Tag tone="warn">At risk</Tag>}
                    </div>
                    {hasCustomName(s.wallet) && <div className="hidden text-[13px] md:block"><ShortAddress address={s.wallet.address} /></div>}
                    {/* phone: coins + count under the name */}
                    <div className="mt-1 flex items-center gap-1 md:hidden">
                      {ps.slice(0, 4).map((p) => (
                        <CoinIcon key={p.coin} coin={p.coin} size={16} />
                      ))}
                      <span className="ml-1 truncate text-xs text-fg-3">
                        {ps.length ? `${ps.length} position${ps.length === 1 ? "" : "s"} · ${effLeverage.toFixed(1)}×` : "No open positions"}
                      </span>
                    </div>
                  </div>
                  {/* desktop: coin logos */}
                  <div className="hidden min-w-0 flex-1 items-center gap-1.5 md:flex">
                    {s.error ? (
                      <span className="text-sm text-short">Couldn&apos;t load this wallet</span>
                    ) : ps.length ? (
                      <>
                        {ps.slice(0, 6).map((p) => (
                          <CoinIcon key={p.coin} coin={p.coin} size={26} />
                        ))}
                        {ps.length > 6 && <span className="ml-1 whitespace-nowrap text-xs text-fg-3">+{ps.length - 6} more</span>}
                      </>
                    ) : (
                      <>
                        <span className="text-sm text-fg-2">No open positions</span>
                        {close?.realizedPnl !== undefined && (
                          <span className="ml-2 truncate rounded-full bg-long-soft px-2.5 py-1 text-xs text-long">
                            Closed {coinLabel(close.coin)} {close.side} · {signedUsd(close.realizedPnl)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  {/* phone: notional with PnL underneath */}
                  <div className="flex shrink-0 flex-col items-end gap-0.5 md:hidden">
                    <span className="num text-[15px]">{usd(ntl)}</span>
                    <span className={cn("num text-[13px]", pnlTone)}>{pnlText}</span>
                  </div>
                  <Figure label="Open notional" value={usd(ntl)} className="hidden md:flex md:w-[130px]" />
                  <Figure label="Unrealized PnL" value={ps.length ? signedUsd(wpnl) : "—"} tone={ps.length ? pnlTone : "text-fg-3"} className="hidden md:flex md:w-[130px]" />
                  <Figure label="Leverage" value={ps.length ? `${effLeverage.toFixed(1)}×` : "—"} tone={ps.length ? undefined : "text-fg-3"} className="hidden md:flex md:w-[100px]" />
                  <ChevronRight className="size-[18px] shrink-0 text-fg-3" />
                </Link>
              </div>
            );
          })}
        </Card>
      )}

      {rows.length > 0 && (
        <>
          <SectionHeading title="Exposure by asset" description="Net position size across all wallets." />
          <Card className="px-4 py-1.5 md:px-7 md:py-3">
            {rows.map(([coin, v], i) => (
              <div
                key={coin}
                className={cn(
                  "flex flex-col gap-2.5 py-3.5 md:flex-row md:items-center md:gap-5",
                  i < rows.length - 1 && "border-b border-line-subtle",
                )}
              >
                <div className="flex items-center justify-between md:contents">
                  <span className="flex items-center gap-2.5 md:w-[150px] md:gap-3">
                    <CoinIcon coin={coin} size={22} />
                    <span className="text-sm md:text-base">{coinLabel(coin)}</span>
                  </span>
                  <span className={cn("num text-[13px] md:order-3 md:w-[170px] md:text-right md:text-[15px]", v < 0 ? "text-short" : "text-long")}>
                    {usd(Math.abs(v))} {v < 0 ? "short" : "long"}
                  </span>
                </div>
                <div className="h-1 flex-1 rounded-full bg-muted md:order-2 md:h-1.5">
                  <div
                    className={cn("h-full rounded-full", v < 0 ? "bg-short" : "bg-long")}
                    style={{ width: `${Math.max(1.5, (Math.abs(v) / maxExp) * 100)}%` }}
                  />
                </div>
                <span className="num hidden w-11 text-right text-[13px] text-fg-3 md:order-4 md:block">
                  {notional ? Math.round((Math.abs(v) / notional) * 100) : 0}%
                </span>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}

function Figure({ label, value, tone, className }: { label: string; value: string; tone?: string; className?: string }) {
  return (
    <div className={cn("shrink-0 flex-col items-end gap-0.5", className)}>
      <span className="text-xs text-fg-3">{label}</span>
      <span className={cn("num truncate text-[15px]", tone)}>{value}</span>
    </div>
  );
}
