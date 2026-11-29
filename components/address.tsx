import { shortAddress } from "@/lib/format";
import { cn } from "./ui";

/**
 * "0x469…f58a5" with the part you remember highlighted:
 *   0x469…  dim (just says "address") · f5 normal · 8a5 bright and bold.
 * tone="inherit" keeps the surrounding colour (e.g. inside a coloured label) and only varies opacity/weight.
 * The full address is in the tooltip. Plain-text places (push, titles, aria labels) use shortAddress().
 */
export function ShortAddress({ address, tone = "default", className }: { address: string; tone?: "default" | "inherit"; className?: string }) {
  const a = address.toLowerCase();
  const plain = tone === "inherit";
  return (
    <span className={cn("num whitespace-nowrap", className)} title={a} aria-label={shortAddress(a)}>
      <span className={plain ? "opacity-55" : "text-fg-3"} aria-hidden>
        {a.slice(0, 5)}…
      </span>
      <span className={plain ? "opacity-80" : "text-fg-2"} aria-hidden>
        {a.slice(-5, -3)}
      </span>
      <span className={cn("font-semibold", !plain && "text-fg")} aria-hidden>
        {a.slice(-3)}
      </span>
    </span>
  );
}

/** A wallet's name: its custom name, or the highlighted short address when it has none. */
export function WalletName({
  name,
  address,
  tone,
  className,
}: {
  name?: string;
  address: string;
  tone?: "default" | "inherit";
  className?: string;
}) {
  const custom = name?.trim();
  if (custom && custom !== shortAddress(address)) return <span className={className}>{custom}</span>;
  return <ShortAddress address={address} tone={tone} className={className} />;
}
