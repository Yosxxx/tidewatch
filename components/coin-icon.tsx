"use client";

import { useState } from "react";
import { Coins } from "lucide-react";
import { coinLabel } from "@/lib/format";
import { cn } from "./ui";

/**
 * The coin's real logo, from the same icon set the Hyperliquid app uses
 * (works for builder markets too, e.g. "xyz:META"). Unknown coins fall back
 * to a neutral coin glyph rather than a letter.
 */
export function coinIconUrl(coin: string) {
  return `https://app.hyperliquid.xyz/coins/${encodeURIComponent(coin)}.svg`;
}

export function CoinIcon({ coin, size = 28, className }: { coin: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-fg-3", className)}
        style={{ width: size, height: size }}
        title={coinLabel(coin)}
      >
        <Coins style={{ width: size * 0.55, height: size * 0.55 }} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small remote SVGs; no optimization needed
    <img
      src={coinIconUrl(coin)}
      alt={`${coinLabel(coin)} logo`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn("shrink-0 rounded-full bg-muted object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}
