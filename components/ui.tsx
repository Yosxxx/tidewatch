import type { ReactNode } from "react";
import type { WalletColor } from "@/lib/types";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[20px] border border-line-subtle bg-card", className)}>{children}</div>;
}

const BUTTON = {
  primary: "bg-fg text-bg hover:bg-[#d9d9d9]",
  secondary: "border border-line bg-bg text-fg hover:bg-muted",
  danger: "bg-short-soft text-short hover:bg-[#3a1a1a]",
  ghost: "text-fg-2 hover:bg-muted hover:text-fg",
} as const;

export function buttonClass(variant: keyof typeof BUTTON = "secondary", size: "sm" | "md" = "md") {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg-3",
    size === "sm" ? "h-9 px-3.5 text-[13px]" : "h-11 px-[18px] text-[15px]",
    BUTTON[variant],
  );
}

export const WALLET_BG: Record<WalletColor, string> = {
  blue: "bg-w-blue",
  red: "bg-w-red",
  teal: "bg-w-teal",
  violet: "bg-w-violet",
  green: "bg-w-green",
};

/**
 * 5×5 mirrored identicon derived from the wallet address — the same idea as the
 * "blockies" wallets show — so every address gets a stable, recognisable mark.
 */
function identiconCells(address: string): [number, number][] {
  const hex = address.toLowerCase().replace(/^0x/, "");
  const cells: [number, number][] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      const nibble = parseInt(hex[(row * 3 + col) * 2 + 1] ?? "0", 16);
      if (nibble % 2 === 0) {
        cells.push([col, row]);
        if (col < 2) cells.push([4 - col, row]);
      }
    }
  }
  return cells;
}

export function WalletAvatar({
  color,
  address,
  label,
  size = 40,
  className,
}: {
  color: WalletColor;
  address?: string;
  label?: string;
  size?: number;
  className?: string;
}) {
  const radius = Math.round(size * 0.3);
  if (address) {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden", WALLET_BG[color], className)}
        style={{ width: size, height: size, borderRadius: radius }}
        aria-hidden
      >
        <svg viewBox="-1.2 -1.2 7.4 7.4" width={size} height={size} shapeRendering="crispEdges">
          {identiconCells(address).map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="white" fillOpacity="0.92" />
          ))}
        </svg>
      </span>
    );
  }
  return (
    <span
      className={cn("num inline-flex shrink-0 items-center justify-center font-medium text-white", WALLET_BG[color], className)}
      style={{ width: size, height: size, borderRadius: radius, fontSize: Math.max(11, size * 0.3) }}
    >
      {label}
    </span>
  );
}

export function WalletDot({ color }: { color: WalletColor }) {
  return <span className={cn("inline-block size-[7px] shrink-0 rounded-full", WALLET_BG[color])} />;
}

export function SidePill({ side }: { side: "long" | "short" }) {
  const long = side === "long";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium leading-none",
        long ? "bg-long-soft text-long" : "bg-short-soft text-short",
      )}
    >
      <span className={cn("size-1.5 rounded-full", long ? "bg-long" : "bg-short")} />
      {long ? "Long" : "Short"}
    </span>
  );
}

const TONES = {
  neutral: "bg-muted text-fg-2",
  warn: "bg-warn-soft text-warn",
  limit: "bg-limit-soft text-limit",
  long: "bg-long-soft text-long",
  short: "bg-short-soft text-short",
} as const;

export function Tag({ tone = "neutral", className, children }: { tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  note,
  tone,
  className,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "long" | "short" | "warn";
  className?: string;
}) {
  return (
    <Card className={cn("p-4 transition-colors hover:border-fg-3/40 hover:bg-hover md:p-6", className)}>
      <div className="text-xs font-medium text-fg-2 md:text-[13px]">{label}</div>
      <div
        className={cn(
          "num mt-1.5 whitespace-nowrap text-[22px] font-medium tracking-tight md:mt-2.5 md:text-[26px] lg:text-[30px]",
          tone === "long" && "text-long",
          tone === "short" && "text-short",
          tone === "warn" && "text-warn",
        )}
      >
        {value}
      </div>
      {note && <div className="mt-1 text-xs text-fg-3 md:mt-2 md:text-[13px]">{note}</div>}
    </Card>
  );
}

export type SummaryItem = { label: string; value: string; note?: string; tone?: "long" | "short" | "warn" };

/** One quiet card with up to four figures separated by dividers (2×2 on phones). */
export function Summary({ items, className }: { items: SummaryItem[]; className?: string }) {
  return (
    <Card className={cn("grid grid-cols-2 overflow-hidden md:flex md:py-7", className)}>
      {items.map((it, i) => (
        <div
          key={it.label}
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-1.5 px-5 py-[18px] md:gap-2 md:px-8 md:py-0",
            i % 2 === 1 && "border-l border-line-subtle",
            i < 2 && "border-b border-line-subtle md:border-b-0",
            i > 0 && "md:border-l md:border-line-subtle",
          )}
        >
          <span className="text-xs font-medium text-fg-2 md:text-[13px]">{it.label}</span>
          <span
            className={cn(
              "num truncate text-[22px] font-medium tracking-[-0.02em] md:text-2xl",
              it.tone === "long" && "text-long",
              it.tone === "short" && "text-short",
              it.tone === "warn" && "text-warn",
            )}
          >
            {it.value}
          </span>
          {it.note && <span className="hidden truncate text-xs text-fg-3 md:block">{it.note}</span>}
        </div>
      ))}
    </Card>
  );
}

export function SectionHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="mb-3.5 mt-12 flex flex-wrap items-end justify-between gap-4 md:mb-5 md:mt-[88px]">
      <div>
        <h2 className="text-[26px] font-medium leading-[34px] tracking-[-0.015em]">{title}</h2>
        {description && <p className="mt-1.5 hidden text-sm text-fg-2 md:block">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange?: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg-3 disabled:opacity-50",
        checked ? "bg-fg hover:bg-[#d9d9d9]" : "bg-muted hover:bg-[#333]",
      )}
    >
      <span
        className={cn(
          "inline-block size-5 rounded-full shadow transition-transform duration-200 ease-out",
          checked ? "translate-x-[21px] bg-bg" : "translate-x-[3px] bg-fg-3",
        )}
      />
    </button>
  );
}
