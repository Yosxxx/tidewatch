"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { shortAddress, walletLabel } from "@/lib/format";
import { WALLET_COLORS, type Wallet, type WalletColor } from "@/lib/types";
import { useActivity } from "./activity";
import { buttonClass, cn, Toggle, WALLET_BG, WalletAvatar } from "./ui";
import { lockPageScroll } from "./scroll-lock";

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export function Modal({
  title,
  description,
  onClose,
  children,
  icon,
  wide,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  icon?: ReactNode;
  /** Wider dialog for charts and tables. */
  wide?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Freeze the page behind (iOS-safe); separate effect so a new onClose doesn't unlock/relock.
  useEffect(() => lockPageScroll(), []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center md:p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn("no-scrollbar max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] border border-line bg-card px-5 pb-8 pt-3 shadow-2xl md:rounded-3xl md:p-7", wide ? "md:max-w-[980px]" : "md:max-w-[440px]")}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line md:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-4">
            {icon}
            <div>
              <h2 id={titleId} className="text-[22px] font-medium tracking-tight">{title}</h2>
              {description && <p className="mt-1.5 text-sm leading-relaxed text-fg-2">{description}</p>}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full bg-muted p-2 text-fg-2 hover:text-fg">
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, helper, error, children }: { label: string; helper?: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
      {(error || helper) && <span className={cn("text-xs", error ? "text-short" : "text-fg-3")}>{error || helper}</span>}
    </label>
  );
}

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-bg px-3.5 text-sm text-fg outline-none placeholder:text-fg-3 focus:border-fg-3 focus:ring-[3px] focus:ring-fg-3/30";

function ColorPicker({ value, onChange }: { value: WalletColor; onChange: (c: WalletColor) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[13px] font-medium">Color</span>
      <div className="flex gap-2.5" role="radiogroup" aria-label="Wallet color">
        {WALLET_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn("rounded-[14px] p-[3px] ring-2", value === c ? "ring-fg" : "ring-transparent")}
          >
            <span className={cn("block size-8 rounded-[10px]", WALLET_BG[c])} />
          </button>
        ))}
      </div>
    </div>
  );
}

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

export function WalletFormDialog({
  wallet,
  nextColor = "violet",
  onClose,
}: {
  wallet?: Wallet; // edit mode when provided
  nextColor?: WalletColor;
  onClose: () => void;
}) {
  const router = useRouter();
  const { message, refresh } = useActivity();
  const [address, setAddress] = useState("");
  const [name, setName] = useState(wallet?.name ?? "");
  const [color, setColor] = useState<WalletColor>(wallet?.color ?? nextColor);
  const [alerts, setAlerts] = useState(wallet?.alerts ?? true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const editing = !!wallet;
  const addressError = !editing && address && !ADDRESS_RE.test(address.trim()) ? "Must be a 42-character address starting with 0x" : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (editing) {
        await api(`/api/wallets/${wallet.address}`, "PATCH", { name, color, alerts });
        message("Changes saved");
      } else {
        const w = (await api("/api/wallets", "POST", { address: address.trim(), name, color, alerts })) as Wallet;
        message(`${walletLabel(w)} added`);
      }
      onClose();
      router.refresh();
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "Edit wallet" : "Add a wallet"}
      description={editing ? undefined : "Paste any Hyperliquid address to start tracking its open perps."}
      onClose={onClose}
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        {editing ? (
          <div className="flex items-center gap-3.5 rounded-2xl border border-line p-3.5">
            <WalletAvatar color={color} address={wallet.address} size={40} />
            <div className="min-w-0">
              <div className="num truncate text-[13px] font-medium">{wallet.address}</div>
              <div className="text-xs text-fg-3">Address can't be changed</div>
            </div>
          </div>
        ) : (
          <Field label="Wallet address" error={addressError} helper="Public on-chain address — nothing is signed or connected.">
            <input
              ref={first}
              className={cn(inputClass, "num")}
              placeholder="0x…"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              required
            />
          </Field>
        )}
        <Field label="Name" helper="Optional. Leave it empty to show the short address instead.">
          <input
            ref={editing ? first : undefined}
            className={inputClass}
            placeholder={ADDRESS_RE.test((wallet?.address ?? address).trim()) ? shortAddress((wallet?.address ?? address).trim().toLowerCase()) : "0x469e9…f58a5"}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        <div className="flex items-center gap-3.5 rounded-[14px] bg-muted px-4 py-3.5">
          <div className="flex-1">
            <div className="text-sm font-medium">Notifications</div>
            <div className="text-xs text-fg-2">Alert me when this wallet opens, closes or places limit orders</div>
          </div>
          <Toggle checked={alerts} onChange={setAlerts} label="Notifications for this wallet" />
        </div>
        {error && <p className="rounded-lg bg-short-soft px-3 py-2 text-sm text-short">{error}</p>}
        <div className="flex flex-col-reverse gap-2.5 pt-1 md:flex-row md:justify-end">
          <button type="button" className={buttonClass("secondary")} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonClass("primary")} disabled={busy || (!editing && (!address || !!addressError))}>
            {!editing && <Plus className="size-4" />}
            {busy ? "Saving…" : editing ? "Save changes" : "Add wallet"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DeleteWalletDialog({
  wallet,
  summary,
  onClose,
  onDeleted,
}: {
  wallet: Wallet;
  summary?: { label: string; value: string }[];
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const { message, refresh } = useActivity();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function confirm() {
    setBusy(true);
    try {
      await api(`/api/wallets/${wallet.address}`, "DELETE");
      message(`${walletLabel(wallet)} removed`);
      onClose();
      onDeleted?.();
      router.refresh();
      refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Stop tracking ${walletLabel(wallet)}?`}
      description={`${shortAddress(wallet.address)} will be removed from your dashboard and alerts. Its positions on Hyperliquid aren't affected — you can add it back any time.`}
      onClose={onClose}
      icon={
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-danger text-white">
          <Trash2 className="size-5" />
        </span>
      }
    >
      {summary && (
        <div className="mb-6 flex justify-between rounded-[14px] bg-muted px-4 py-3.5">
          {summary.map((s) => (
            <div key={s.label}>
              <div className="text-xs text-fg-3">{s.label}</div>
              <div className="num text-sm font-medium">{s.value}</div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="mb-4 rounded-lg bg-short-soft px-3 py-2 text-sm text-short">{error}</p>}
      <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
        <button type="button" className={buttonClass("secondary")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={buttonClass("danger")} onClick={confirm} disabled={busy}>
          {busy ? "Removing…" : "Remove wallet"}
        </button>
      </div>
    </Modal>
  );
}
