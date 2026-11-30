"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ActivityItem } from "@/lib/data";
import { settingFor } from "@/lib/events";
import { dayKey, hasCustomName, localDate, localDayKey, localZone, utcDate, walletLabel } from "@/lib/format";
import { ShortAddress, WalletName } from "./address";
import type { Settings, Wallet } from "@/lib/types";
import { useActivity } from "./activity";
import { EventItem } from "./event-item";
import { useLocalReady } from "./local-time";
import Link from "next/link";
import { useOwner, useUsername, useVisitorPrefs } from "./owner";
import { PushControls } from "./push-controls";
import { buttonClass, Card, cn, Toggle } from "./ui";

const TABS = [
  { key: "all", label: "All", match: () => true },
  { key: "opened", label: "Opened", match: (e: ActivityItem) => e.type === "opened" },
  { key: "closed", label: "Closed", match: (e: ActivityItem) => e.type === "closed" },
  { key: "resized", label: "Size changes", desktopOnly: true, match: (e: ActivityItem) => settingFor(e.type) === "resized" },
  { key: "limits", label: "Limit orders", short: "Limits", match: (e: ActivityItem) => e.type === "limit" || e.type === "trigger" },
] as const;

/** Day heading in the viewer's time zone once in the browser (UTC on the server's first render). */
function dayLabel(ms: number, local: boolean) {
  const key = local ? localDayKey : dayKey;
  const k = key(ms);
  const date = local ? localDate(ms) : utcDate(ms).replace(/ \d{4}$/, "");
  if (k === key(Date.now())) return `Today · ${date}`;
  if (k === key(Date.now() - 86_400_000)) return `Yesterday · ${date}`;
  return date;
}

export function AlertsView({
  events,
  wallets,
  initialSettings,
  vapidKey,
}: {
  events: ActivityItem[];
  wallets: Wallet[];
  initialSettings: Settings;
  vapidKey?: string;
}) {
  const { markAllRead } = useActivity();
  const owner = useOwner();
  const member = useUsername() !== null && !owner;
  const { prefs, setPopups, toggleMute } = useVisitorPrefs();
  /** Whether an event alerts this viewer (owner: their wallet switches; visitor: not muted in this browser). */
  const alerting = (e: ActivityItem) => (owner ? e.notify : e.notable && !prefs.muted.includes(e.address));
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [wallet, setWallet] = useState("all");
  const [showSmall, setShowSmall] = useState(false);
  const [settings, setSettings] = useState(initialSettings);
  const [minInput, setMinInput] = useState(String(initialSettings.minNotional));
  const [seenBefore, setSeenBefore] = useState<number | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const local = useLocalReady();

  // Remember what was new on arrival (for the dots), then mark everything read.
  useEffect(() => {
    setSeenBefore(Number(localStorage.getItem("tw:lastSeen")) || Date.now() - 24 * 3600_000);
    markAllRead();
  }, [markAllRead]);

  const visible = useMemo(
    () => events.filter((e) => (showSmall || e.notable) && (wallet === "all" || e.address === wallet)),
    [events, showSmall, wallet],
  );
  const filtered = useMemo(() => visible.filter(TABS.find((t) => t.key === tab)!.match), [visible, tab]);
  const groups = useMemo(() => {
    const m = new Map<string, ActivityItem[]>();
    for (const e of filtered) m.set(dayLabel(e.time, local), [...(m.get(dayLabel(e.time, local)) ?? []), e]);
    return [...m.entries()];
  }, [filtered, local]);
  const newCount = seenBefore === null ? 0 : events.filter((e) => alerting(e) && e.time > seenBefore).length;

  function update(patch: Partial<Settings>) {
    const next = { ...settings, ...patch, notify: { ...settings.notify, ...patch.notify }, channels: { ...settings.channels, ...patch.channels } };
    setSettings(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      window.dispatchEvent(new Event("tw:settings-changed"));
    }, 400);
  }
  const notify = (k: keyof Settings["notify"]) => (v: boolean) => update({ notify: { ...settings.notify, [k]: v } });

  return (
    <>
      <section className="flex flex-col gap-2 pb-5 pt-9 md:flex-row md:items-end md:justify-between md:gap-6 md:pb-12 md:pt-20">
        <div className="flex flex-col gap-2 md:gap-3">
          <h1 className="text-[34px] font-medium leading-10 tracking-[-0.03em] md:text-[40px] md:leading-[48px] md:tracking-[-0.025em]">Alerts</h1>
          <p className="text-base leading-[26px] text-fg-2 md:max-w-[560px]">
            <span className="md:hidden">{newCount ? `${newCount} new since you last looked` : "You're all caught up"}</span>
            <span className="hidden md:inline">Every time a wallet you follow opens, closes or resizes a position, or places limit orders.</span>
          </p>
        </div>
        <div className="hidden md:block">
          <button type="button" className={buttonClass("secondary")} onClick={() => { markAllRead(); setSeenBefore(Date.now()); }}>
            Mark all as read
          </button>
        </div>
      </section>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:gap-8">
        <div className="min-w-0 flex-1">
          <h2 className="mb-4 mt-4 text-[22px] font-medium tracking-[-0.02em] xl:hidden">Alert history</h2>
          {/* phone: segmented tabs above the list */}
          <div className="mb-6 flex rounded-xl bg-card p-[3px] md:hidden">
            {TABS.filter((t) => !("desktopOnly" in t)).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn("flex-1 rounded-[9px] py-2 text-sm", tab === t.key ? "bg-muted text-fg" : "text-fg-2")}
              >
                {"short" in t ? t.short : t.label}
              </button>
            ))}
          </div>

          <Card className="md:overflow-hidden max-md:rounded-none max-md:border-0 max-md:bg-transparent">
            <div className="hidden items-center justify-between gap-3 border-b border-line-subtle px-5 py-4 md:flex">
              <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors", tab === t.key ? "bg-muted text-fg" : "text-fg-2 hover:text-fg")}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <select
                value={wallet}
                onChange={(e) => setWallet(e.target.value)}
                className="h-9 rounded-[10px] border border-line bg-bg px-3 text-sm outline-none"
                aria-label="Filter by wallet"
              >
                <option value="all">All wallets</option>
                {wallets.map((w) => (
                  <option key={w.address} value={w.address}>{walletLabel(w)}</option>
                ))}
              </select>
            </div>

            {groups.length === 0 && <p className="px-6 py-12 text-center text-sm text-fg-2">Nothing here yet.</p>}
            {groups.map(([label, list], i) => (
              <div key={label}>
                <div className="px-1 pb-2 text-[13px] font-medium text-fg-3 md:px-7 md:pb-1 md:pt-5 md:text-xs md:font-normal">
                  {label}
                  {i === 0 && <span className="font-normal"> · times in {local ? localZone() : "UTC"}</span>}
                </div>
                <div className="rounded-[20px] border border-line-subtle bg-card p-1 md:rounded-none md:border-0 md:bg-transparent md:px-2 md:pb-2 md:pt-0">
                  {list.map((e) => (
                    <EventItem
                      key={e.id}
                      event={e}
                      time="clock"
                      unread={seenBefore !== null && alerting(e) && e.time > seenBefore}
                      href={`/wallets/${e.address}`}
                      className={cn("px-4 py-4 md:px-5", !e.notable && "opacity-60")}
                    />
                  ))}
                </div>
              </div>
            ))}
          </Card>
        </div>

        {/* Settings first on phones and tablets (no scrolling past the history to reach them); beside the feed on wide screens. */}
        <div className="order-first grid w-full shrink-0 items-start gap-5 md:grid-cols-2 xl:sticky xl:top-6 xl:order-none xl:flex xl:w-[380px] xl:flex-col">
          {!owner ? (
            <>
              <SettingsCard
                title={member ? "Your alerts" : "Your pop-ups"}
                description={
                  member
                    ? "Wallets you switch off here won't pop up or send push notifications to your devices. Only affects you."
                    : "Saved only in this browser. They don't change anything for anyone else."
                }
              >
                <Row title="Show pop-ups while the site is open" checked={prefs.popups} onChange={setPopups} />
                <div className="px-6 pb-2 pt-3 text-[13px] font-medium text-fg-3">Wallets</div>
                {wallets.map((w) => (
                  <Row
                    key={w.address}
                    title={<WalletName name={w.name} address={w.address} />}
                    label={walletLabel(w)}
                    sub={hasCustomName(w) ? <ShortAddress address={w.address} /> : undefined}
                    checked={!prefs.muted.includes(w.address)}
                    onChange={() => toggleMute(w.address)}
                  />
                ))}
                <Row title="Show smaller trades in the feed" checked={showSmall} onChange={setShowSmall} />
              </SettingsCard>
              {member ? (
                <SettingsCard title="Push notifications" description="Get alerts on this device even when Tidewatch is closed.">
                  <div className="px-6 pb-2 pt-1">
                    <PushControls vapidKey={vapidKey} />
                  </div>
                </SettingsCard>
              ) : (
                <SettingsCard
                  title="Push notifications"
                  description="Get whale alerts on your phone or computer even when Tidewatch is closed. It's free: create an account, then turn them on here."
                >
                  <div className="flex gap-2 px-6 pb-2 pt-1">
                    <Link href="/signup" className={buttonClass("primary")}>
                      Sign up
                    </Link>
                    <Link href="/login" className={buttonClass("ghost")}>
                      Log in
                    </Link>
                  </div>
                </SettingsCard>
              )}
            </>
          ) : (
          <>
          <SettingsCard title="Notify me when a whale…">
            <Row title="Opens a position" sub="Starts a new position from zero" checked={settings.notify.opened} onChange={notify("opened")} />
            <Row title="Closes a position" sub="Fully exits, with profit or loss" checked={settings.notify.closed} onChange={notify("closed")} />
            <Row title="Adds to or trims a position" sub="Changes the size of an open position" checked={settings.notify.resized} onChange={notify("resized")} />
            <Row title="Places limit orders" sub="Resting orders, incl. take-profit ladders" checked={settings.notify.limits} onChange={notify("limits")} />
            <Row title="Sets take-profit / stop-loss" sub="Trigger orders on a position" checked={settings.notify.triggers} onChange={notify("triggers")} />
          </SettingsCard>

          <SettingsCard title="Only for bigger moves">
            <label className="flex flex-col gap-2 px-6 pb-2 pt-2">
              <span className="text-[13px] font-medium">Minimum size</span>
              <span className="flex h-12 items-center gap-1 rounded-xl border border-line bg-bg px-3.5 focus-within:border-fg-3">
                <span className="num text-fg-3">$</span>
                <input
                  inputMode="numeric"
                  value={Number(minInput || 0).toLocaleString("en-US")}
                  onChange={(e) => setMinInput(e.target.value.replace(/[^\d]/g, ""))}
                  onBlur={() => update({ minNotional: Number(minInput) || 0 })}
                  className="num w-full bg-transparent text-[15px] outline-none"
                  aria-label="Minimum size in US dollars"
                />
              </span>
              <span className="text-xs text-fg-3">Smaller trades don&apos;t send a notification.</span>
            </label>
            <Row title="Show smaller trades in the feed" checked={showSmall} onChange={setShowSmall} />
            <label className="flex items-center justify-between gap-3 px-6 py-3">
              <span className="flex flex-col">
                <span className="text-sm">Group bursts of fills</span>
                <span className="text-xs text-fg-3">One alert for fills this close together</span>
              </span>
              <select
                value={settings.groupWindowSec}
                onChange={(e) => update({ groupWindowSec: Number(e.target.value) })}
                className="h-9 rounded-[10px] border border-line bg-bg px-2 text-sm outline-none"
              >
                {[60, 120, 300, 600, 900].map((s) => (
                  <option key={s} value={s}>{s / 60} min</option>
                ))}
              </select>
            </label>
          </SettingsCard>

          <SettingsCard title="This device" description="Get alerts even when the site is closed.">
            <div className="px-6 pb-2 pt-1">
              <PushControls vapidKey={vapidKey} />
            </div>
            <Row
              title="Pop-ups while the site is open"
              checked={settings.channels.toast}
              onChange={(v) => update({ channels: { ...settings.channels, toast: v } })}
            />
          </SettingsCard>
          </>
          )}
        </div>
      </div>
    </>
  );
}

function SettingsCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="py-2">
      <div className="flex flex-col gap-1 px-6 pb-2 pt-4">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {description && <p className="text-sm text-fg-2">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

function Row({
  title,
  sub,
  label,
  checked,
  onChange,
}: {
  title: ReactNode;
  sub?: ReactNode;
  /** Toggle label for screen readers when the title isn't plain text. */
  label?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-4 px-6 py-3">
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm">{title}</span>
        {sub && <span className="text-xs text-fg-3">{sub}</span>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label ?? String(title)} />
    </div>
  );
}
