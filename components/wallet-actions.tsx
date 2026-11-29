"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, MoreHorizontal } from "lucide-react";
import { shortAddress } from "@/lib/format";
import type { Wallet } from "@/lib/types";
import { buttonClass } from "./ui";
import { DeleteWalletDialog, WalletFormDialog } from "./wallet-dialogs";

export function WalletActions({ wallet, summary }: { wallet: Wallet; summary: { label: string; value: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  const [menu, setMenu] = useState(false);
  return (
    <>
      <div className="hidden gap-2.5 md:flex">
        <button type="button" className={buttonClass("secondary")} onClick={() => setOpen("edit")}>Edit</button>
        <button type="button" className={buttonClass("ghost")} onClick={() => setOpen("delete")}>Remove</button>
      </div>
      {/* phones: one "more" button with a small menu */}
      <div className="relative md:hidden">
        <button
          type="button"
          aria-label="Wallet actions"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          className="inline-flex size-11 items-center justify-center rounded-xl border border-line hover:bg-muted"
        >
          <MoreHorizontal className="size-5" />
        </button>
        {menu && (
          <div className="absolute right-0 top-12 z-20 w-44 rounded-xl border border-line bg-card p-1 shadow-2xl">
            <button type="button" className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted" onClick={() => { setMenu(false); setOpen("edit"); }}>
              Edit wallet
            </button>
            <button type="button" className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-short hover:bg-muted" onClick={() => { setMenu(false); setOpen("delete"); }}>
              Remove
            </button>
          </div>
        )}
      </div>
      {open === "edit" && <WalletFormDialog wallet={wallet} onClose={() => setOpen(null)} />}
      {open === "delete" && (
        <DeleteWalletDialog wallet={wallet} summary={summary} onClose={() => setOpen(null)} onDeleted={() => router.push("/wallets")} />
      )}
    </>
  );
}

export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(address);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="num group inline-flex max-w-full items-center gap-2 text-left text-[13px] text-fg-3 hover:text-fg md:text-fg-2"
      aria-label="Copy address"
    >
      {/* Full address when there's room; 0x469e9…f58a5 on narrow screens. Copy always copies the full one. */}
      <span className="hidden truncate md:inline">{address}</span>
      <span className="md:hidden">{shortAddress(address)}</span>
      {copied ? <Check className="size-3.5 shrink-0 text-long" /> : <Copy className="size-3.5 shrink-0 text-fg-3 group-hover:text-fg-2" />}
    </button>
  );
}
