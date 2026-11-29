import Link from "next/link";
import { WalletName } from "./address";
import { ArrowDownRight, ArrowUpRight, Check, Clock, Plus, Repeat, Target, X } from "lucide-react";
import type { ActivityItem } from "@/lib/data";
import { describe } from "@/lib/events";
import { signedUsd, timeAgo, usd } from "@/lib/format";
import type { EventType } from "@/lib/types";
import { CoinIcon } from "./coin-icon";
import { LocalTime } from "./local-time";
import { cn } from "./ui";

const ICON: Record<EventType, typeof Plus> = {
  opened: Plus,
  increased: ArrowUpRight,
  reduced: ArrowDownRight,
  closed: Check,
  flipped: Repeat,
  limit: Clock,
  trigger: Target,
};

/** Short verb shown next to the wallet name. */
const LABEL: Record<EventType, string> = {
  opened: "Opened",
  increased: "Added",
  reduced: "Trimmed",
  closed: "Closed",
  flipped: "Flipped",
  limit: "Limit orders",
  trigger: "TP / SL",
};

const TONE: Record<EventType, { tile: string; label: string }> = {
  opened: { tile: "bg-blue-soft text-blue", label: "text-blue" },
  increased: { tile: "bg-blue-soft text-blue", label: "text-blue" },
  reduced: { tile: "bg-muted text-fg-2", label: "text-fg-2" },
  closed: { tile: "bg-muted text-fg-2", label: "text-fg-2" },
  flipped: { tile: "bg-muted text-fg-2", label: "text-fg-2" },
  limit: { tile: "bg-limit-soft text-limit", label: "text-limit" },
  trigger: { tile: "bg-limit-soft text-limit", label: "text-limit" },
};

/**
 * One whale event. Desktop: a single row with the amount on the right.
 * Phones (and `stacked`, used by toasts): who/what/when on top, title, then detail + amount.
 */
export function EventItem({
  event,
  time = "relative",
  onClose,
  className,
  href,
  unread,
  stacked,
}: {
  event: ActivityItem;
  /** "clock" shows the time of day in the viewer's time zone. */
  time?: "relative" | "clock";
  onClose?: () => void;
  className?: string;
  /** Makes the whole row a link (with hover state), e.g. to the wallet page. */
  href?: string;
  unread?: boolean;
  stacked?: boolean;
}) {
  const Icon = ICON[event.type];
  const tone = TONE[event.type];
  const { title, detail } = describe(event);
  const pnl = event.realizedPnl !== undefined && ["reduced", "closed", "flipped"].includes(event.type);
  const meta = pnl ? signedUsd(event.realizedPnl!) : usd(event.notional);
  const metaClass = pnl ? (event.realizedPnl! >= 0 ? "text-long" : "text-short") : "text-fg";
  const when = time === "clock" ? <LocalTime ms={event.time} /> : timeAgo(event.time);
  const who = (
    <span className={cn("shrink-0 whitespace-nowrap text-xs", tone.label === "text-fg-2" ? "text-fg-2" : tone.label)}>
      <WalletName name={event.walletName} address={event.address} tone="inherit" /> · {LABEL[event.type]}
    </span>
  );
  const mobile = stacked ? "" : "md:hidden";
  const desktop = stacked ? "hidden" : "hidden md:flex";

  const Wrapper = href ? Link : "div";
  return (
    <Wrapper
      href={href as string}
      className={cn(
        "flex gap-3.5 md:gap-4",
        stacked ? "items-start" : "items-start md:items-center",
        href && "rounded-[14px] transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-fg-3",
        className,
      )}
    >
      <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl", tone.tile)}>
        <Icon className="size-[18px]" strokeWidth={2.2} />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* phone: who · what … when */}
        <div className={cn("flex items-center justify-between gap-2", mobile)}>
          {who}
          <span className="shrink-0 text-xs text-fg-3" suppressHydrationWarning>{when}</span>
        </div>
        <div className="flex items-center gap-2">
          <CoinIcon coin={event.coin} size={18} />
          <span className={cn("min-w-0 text-sm leading-snug text-fg", !stacked && "md:truncate md:text-base")}>{title}</span>
          {unread && <span className="size-[7px] shrink-0 rounded-full bg-blue" aria-label="unread" />}
        </div>
        {/* desktop: who · detail */}
        <div className={cn("min-w-0 items-center gap-2", desktop)}>
          {who}
          <span className="text-xs text-fg-3">·</span>
          <span className="num truncate text-[13px] text-fg-3">{detail}</span>
        </div>
        {/* phone: detail … amount */}
        <div className={cn("flex items-center justify-between gap-3", mobile)}>
          <span className="num min-w-0 truncate text-[13px] text-fg-3">{detail}</span>
          <span className={cn("num shrink-0 text-[13px]", metaClass)}>{meta}</span>
        </div>
      </div>

      <div className={cn("shrink-0 flex-col items-end gap-1", desktop)}>
        <span className={cn("num text-[15px]", metaClass)}>{meta}</span>
        <span className="text-xs text-fg-3" suppressHydrationWarning>{when}</span>
      </div>

      {onClose && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
          className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-fg-3 hover:bg-muted hover:text-fg"
        >
          <X className="size-3.5" />
        </button>
      )}
    </Wrapper>
  );
}
