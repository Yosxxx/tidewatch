"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, GripVertical, MoreVertical, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { hasCustomName, signedUsd, usd, walletLabel } from "@/lib/format";
import { ShortAddress, WalletName } from "./address";
import { MAX_WALLETS, WALLET_COLORS, type Wallet } from "@/lib/types";
import { useActivity } from "./activity";
import { LocalTime } from "./local-time";
import { useOwner } from "./owner";
import { buttonClass, Card, cn, Tag, Toggle, WalletAvatar } from "./ui";
import { DeleteWalletDialog, WalletFormDialog } from "./wallet-dialogs";

export type WalletRow = {
  wallet: Wallet;
  positions: number;
  notional: number;
  equity: number;
  pnl: number;
  risky: boolean;
  error?: string;
};

type Dialog = { kind: "add" } | { kind: "edit"; row: WalletRow } | { kind: "delete"; row: WalletRow } | null;

export function WalletManager({ rows, openAdd }: { rows: WalletRow[]; openAdd?: boolean }) {
  const router = useRouter();
  const { message } = useActivity();
  const owner = useOwner(); // visitors get a read-only list; the API refuses their edits anyway
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "risk">("all");
  const [dialog, setDialog] = useState<Dialog>(openAdd && owner ? { kind: "add" } : null);
  const [menu, setMenu] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  // Custom order (owners): a local copy while dragging / saving; the server's order wins after refresh.
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [grabbed, setGrabbed] = useState<string | null>(null); // only the grip handle starts a drag
  useEffect(() => setOrder(null), [rows]);
  const ordered = useMemo(() => {
    if (!order) return rows;
    const by = new Map(rows.map((r) => [r.wallet.address, r]));
    return order.map((a) => by.get(a)).filter((r): r is WalletRow => !!r);
  }, [rows, order]);
  const canReorder = owner && filter === "all" && !query.trim() && rows.length > 1;

  async function saveOrder(next: string[]) {
    if (next.join() === rows.map((r) => r.wallet.address).join()) return setOrder(null);
    setOrder(next);
    const res = await fetch("/api/wallets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: next }),
    });
    if (!res.ok) {
      message("Couldn't save the new order", "error");
      setOrder(null);
    }
    router.refresh();
  }

  /** Move one wallet up (-1) or down (+1); used by the phone menu. */
  function move(address: string, by: -1 | 1) {
    const list = ordered.map((r) => r.wallet.address);
    const i = list.indexOf(address);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    saveOrder(list);
  }

  /** While dragging over another row, slot the dragged wallet into its place (live preview). */
  function dragOver(target: string) {
    if (!dragging || dragging === target) return;
    const list = (order ?? rows.map((r) => r.wallet.address)).filter((a) => a !== dragging);
    const at = list.indexOf(target);
    const from = ordered.findIndex((r) => r.wallet.address === dragging);
    const to = ordered.findIndex((r) => r.wallet.address === target);
    list.splice(from < to ? at + 1 : at, 0, dragging);
    setOrder(list);
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ordered.filter(
      (r) =>
        (filter === "all" || r.risky) &&
        (!q || walletLabel(r.wallet).toLowerCase().includes(q) || r.wallet.address.includes(q)),
    );
  }, [ordered, query, filter]);

  const full = rows.length >= MAX_WALLETS;
  const nextColor = WALLET_COLORS[rows.length % WALLET_COLORS.length];

  async function toggleAlerts(w: Wallet, alerts: boolean) {
    setPending((p) => ({ ...p, [w.address]: alerts }));
    const res = await fetch(`/api/wallets/${w.address}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alerts }),
    });
    if (!res.ok) message("Couldn't update alerts", "error");
    router.refresh();
    setPending((p) => {
      const { [w.address]: _, ...rest } = p;
      return rest;
    });
  }

  const closeDialog = () => {
    setDialog(null);
    if (openAdd) router.replace("/wallets");
  };

  return (
    <>
      <section className="flex flex-col gap-6 pb-8 pt-8 md:flex-row md:items-end md:justify-between md:pb-10 md:pt-20">
        <div>
          <p className="text-[13px] font-medium text-fg-3">
            {rows.length} of {MAX_WALLETS} wallets
          </p>
          <h1 className="mt-3 text-[34px] font-medium leading-10 tracking-[-0.03em] md:mt-4 md:text-[40px] md:leading-[48px]">Wallets</h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-fg-2 md:mt-3 md:text-lg">
            {owner
              ? "Add, rename or remove the addresses you follow. Changes apply to the dashboard and alerts right away."
              : "The whales this site follows. Choose one to see its positions and trades."}
          </p>
        </div>
        {owner && (
          <button type="button" className={buttonClass("primary")} onClick={() => setDialog({ kind: "add" })} disabled={full}>
            <Plus className="size-4" /> Add wallet
          </button>
        )}
      </section>

      <div className="mb-4 flex flex-col gap-3 md:mb-5 md:flex-row md:items-center md:justify-between">
        <label className="flex h-11 items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 md:w-[360px]">
          <Search className="size-4 text-fg-3" />
          <input
            className="w-full bg-transparent text-sm outline-none placeholder:text-fg-3"
            placeholder="Search by name or address"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="flex gap-2">
          {(
            [
              ["all", `All · ${rows.length}`],
              ["risk", `At risk · ${rows.filter((r) => r.risky).length}`],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={cn(
                "rounded-full px-3 py-1.5 text-[13px] font-medium",
                filter === k ? "bg-fg text-bg" : k === "risk" ? "bg-warn-soft text-warn" : "border border-line text-fg-2",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <Card className="overflow-visible">
        <div className="hidden grid-cols-[minmax(0,2.4fr)_0.7fr_1fr_1fr_1fr_1.2fr_1fr_84px] gap-4 border-b border-line-subtle px-8 py-3.5 text-xs text-fg-3 md:grid">
          <span>Wallet</span>
          <span className="text-right">Positions</span>
          <span className="text-right">Notional</span>
          <span className="text-right">Equity</span>
          <span className="text-right">PnL</span>
          <span className="pl-4">Alerts</span>
          <span>Added</span>
          <span />
        </div>
        {shown.length === 0 && (
          <div className="px-6 py-10 text-center text-sm text-fg-2">
            {rows.length === 0 ? "No wallets yet — add one to get started." : "No wallets match."}
          </div>
        )}
        {shown.map((r, idx) => {
          const w = r.wallet;
          const alerts = pending[w.address] ?? w.alerts;
          return (
            <div
              key={w.address}
              draggable={canReorder && grabbed === w.address}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDragging(w.address);
              }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                dragOver(w.address);
              }}
              onDragEnd={() => {
                setDragging(null);
                setGrabbed(null);
                if (order) saveOrder(order);
              }}
              className={cn(dragging === w.address && "opacity-50", "relative grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-line px-4 py-4 transition-colors last:border-0 hover:bg-white/[0.025] md:grid-cols-[minmax(0,2.4fr)_0.7fr_1fr_1fr_1fr_1.2fr_1fr_84px] md:gap-4 md:px-8")}
            >
              <div className="flex min-w-0 items-center gap-2">
              {canReorder && (
                <span
                  aria-hidden
                  title="Drag to reorder"
                  onMouseDown={() => setGrabbed(w.address)}
                  onMouseUp={() => setGrabbed(null)}
                  className="-ml-3 hidden cursor-grab items-center rounded-md px-1 py-2 text-fg-3 hover:bg-muted hover:text-fg-2 active:cursor-grabbing md:flex"
                >
                  <GripVertical className="size-4" />
                </span>
              )}
              <Link href={`/wallets/${w.address}`} className="flex min-w-0 items-center gap-3">
                <WalletAvatar color={w.color} address={w.address} size={40} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <WalletName name={w.name} address={w.address} className="truncate text-[15px] font-semibold" />
                    {r.risky && <Tag tone="warn">At risk</Tag>}
                  </div>
                  {hasCustomName(w) && <div className="text-xs"><ShortAddress address={w.address} /></div>}
                </div>
              </Link>
              </div>
              <span className="num hidden text-right text-sm md:block">{r.positions}</span>
              <div className="num text-right text-sm md:contents">
                <span className="block md:text-right">{r.error ? "—" : usd(r.notional)}</span>
                <span className="hidden text-right md:block">{r.error ? "—" : usd(r.equity)}</span>
                <span className={cn("block text-xs md:text-right md:text-sm md:font-medium", r.pnl >= 0 ? "text-long" : "text-short")}>
                  {r.error ? "" : signedUsd(r.pnl)}
                </span>
              </div>
              <div className="hidden items-center gap-3 pl-4 md:flex">
                {owner && <Toggle checked={alerts} onChange={(v) => toggleAlerts(w, v)} label={`Alerts for ${walletLabel(w)}`} />}
                <span className={cn("text-[13px]", alerts ? "text-fg-2" : "text-fg-3")}>{alerts ? "On" : "Off"}</span>
              </div>
              <span className="hidden text-[13px] text-fg-2 md:block"><LocalTime ms={w.addedAt} kind="date" year /></span>
              {!owner ? (
                <Link href={`/wallets/${w.address}`} aria-label={`View ${walletLabel(w)}`} className="flex justify-end text-fg-3 hover:text-fg">
                  <ChevronRight className="size-[18px]" />
                </Link>
              ) : (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  aria-label={`Edit ${walletLabel(w)}`}
                  onClick={() => setDialog({ kind: "edit", row: r })}
                  className="hidden size-9 items-center justify-center rounded-[10px] bg-muted text-fg-2 hover:text-fg md:inline-flex"
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${walletLabel(w)}`}
                  onClick={() => setDialog({ kind: "delete", row: r })}
                  className="hidden size-9 items-center justify-center rounded-[10px] bg-short-soft text-short hover:bg-short-soft/70 md:inline-flex"
                >
                  <Trash2 className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`More actions for ${walletLabel(w)}`}
                  aria-expanded={menu === w.address}
                  onClick={() => setMenu(menu === w.address ? null : w.address)}
                  className={cn("inline-flex size-8 items-center justify-center rounded-lg text-fg-2 md:hidden", menu === w.address && "bg-muted")}
                >
                  <MoreVertical className="size-4" />
                </button>
              </div>
              )}
              {owner && menu === w.address && (
                <div className="absolute right-4 top-[62px] z-20 w-52 rounded-[10px] border border-line bg-card p-1 shadow-2xl md:hidden">
                  <Link href={`/wallets/${w.address}`} className="block rounded-md px-2.5 py-2 text-sm hover:bg-muted">View positions</Link>
                  {canReorder && idx > 0 && (
                    <button type="button" className="block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted" onClick={() => { setMenu(null); move(w.address, -1); }}>
                      Move up
                    </button>
                  )}
                  {canReorder && idx < shown.length - 1 && (
                    <button type="button" className="block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted" onClick={() => { setMenu(null); move(w.address, 1); }}>
                      Move down
                    </button>
                  )}
                  <button type="button" className="block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted" onClick={() => { setMenu(null); setDialog({ kind: "edit", row: r }); }}>
                    Edit wallet
                  </button>
                  <button type="button" className="block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted" onClick={() => { setMenu(null); toggleAlerts(w, !alerts); }}>
                    {alerts ? "Mute alerts" : "Turn on alerts"}
                  </button>
                  <div className="my-1 h-px bg-line" />
                  <button type="button" className="block w-full rounded-md px-2.5 py-2 text-left text-sm text-short hover:bg-muted" onClick={() => { setMenu(null); setDialog({ kind: "delete", row: r }); }}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </Card>

      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="h-1.5 w-40 rounded-full bg-line">
            <div className="h-1.5 rounded-full bg-blue" style={{ width: `${(rows.length / MAX_WALLETS) * 100}%` }} />
          </div>
          <span className="num text-[13px] text-fg-2">
            {rows.length} of {MAX_WALLETS} wallets
          </span>
        </div>
        <span className="text-[13px] text-fg-3">
          Max {MAX_WALLETS}: Hyperliquid allows live updates for 10 wallets per connection. Addresses are public data; nothing is signed.
        </span>
      </div>

      {dialog?.kind === "add" && <WalletFormDialog nextColor={nextColor} onClose={closeDialog} />}
      {dialog?.kind === "edit" && <WalletFormDialog wallet={dialog.row.wallet} onClose={closeDialog} />}
      {dialog?.kind === "delete" && (
        <DeleteWalletDialog
          wallet={dialog.row.wallet}
          onClose={closeDialog}
          summary={[
            { label: "Positions", value: String(dialog.row.positions) },
            { label: "Notional", value: usd(dialog.row.notional) },
            { label: "Alerts", value: dialog.row.wallet.alerts ? "On" : "Off" },
          ]}
        />
      )}
    </>
  );
}
