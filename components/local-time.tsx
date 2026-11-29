"use client";

import { useEffect, useState } from "react";
import { localDate, localTime, localZone, utcDate, utcTime } from "@/lib/format";

/** True once running in the browser, where the viewer's time zone is known. */
export function useLocalReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

/**
 * A time or date in the viewer's own time zone.
 * The server doesn't know where the viewer is, so the first render shows UTC and
 * switches to local time as soon as the page loads in the browser.
 */
export function LocalTime({
  ms,
  kind = "time",
  zone = false,
  year = false,
}: {
  ms: number;
  kind?: "time" | "date";
  zone?: boolean;
  year?: boolean;
}) {
  const ready = useLocalReady();
  let text: string;
  if (ready) text = (kind === "time" ? localTime(ms) : localDate(ms, year)) + (zone ? ` ${localZone(ms)}` : "");
  else text = (kind === "time" ? utcTime(ms).replace(" UTC", "") : year ? utcDate(ms) : utcDate(ms).replace(/ \d{4}$/, "")) + (zone ? " UTC" : "");
  return <time dateTime={new Date(ms).toISOString()}>{text}</time>;
}
