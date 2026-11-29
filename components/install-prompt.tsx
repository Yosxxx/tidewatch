"use client";

import { useEffect, useState } from "react";
import { Bell, PlusSquare, Share } from "lucide-react";
import { Logo } from "./nav";
import { useUsername } from "./owner";
import { buttonClass } from "./ui";

const LS_KEY = "tw:install-dismissed";
const SNOOZE_MS = 14 * 86_400_000;

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Suggests installing Tidewatch as an app. Installing is what makes push alerts
 * work on iPhone (iOS only allows web push for Home Screen web apps).
 * - iOS Safari: there is no install API, so it shows the Share → Add to Home Screen steps.
 * - Chrome / Edge / Android: uses the browser's own install prompt.
 */
export function InstallPrompt() {
  const [mode, setMode] = useState<"ios" | "native" | null>(null);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const owner = useUsername() !== null; // anyone signed in can get push alerts; visitors get different wording

  useEffect(() => {
    if (isStandalone()) return;
    const dismissed = Number(localStorage.getItem(LS_KEY));
    if (dismissed && Date.now() - dismissed < SNOOZE_MS) return;

    const onPrompt = (e: Event) => {
      e.preventDefault(); // show our own card instead of the mini-infobar
      setDeferred(e as BeforeInstallPromptEvent);
      setMode("native");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isIOS()) timer = setTimeout(() => setMode("ios"), 4000); // let people see the page first
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      clearTimeout(timer);
    };
  }, []);

  if (!mode) return null;

  const dismiss = () => {
    localStorage.setItem(LS_KEY, String(Date.now()));
    setMode(null);
  };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    dismiss();
  };

  return (
    <div
      role="dialog"
      aria-labelledby="install-title"
      className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[46] flex animate-toast-in flex-col gap-4 rounded-3xl border border-line bg-card p-6 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.7)] md:inset-x-auto md:bottom-6 md:right-6 md:w-[380px]"
    >
      <div className="flex items-center gap-3.5">
        <Logo size={52} />
        <div>
          <h2 id="install-title" className="text-[17px] font-semibold">Install Tidewatch</h2>
          <p className="num text-[13px] text-fg-3">{typeof location !== "undefined" ? location.host : ""}</p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-fg-2">
        {owner
          ? `Add it to your ${mode === "ios" ? "Home Screen" : "device"} to get a notification when a whale opens, closes or places orders, even with the site closed.`
          : `Add it to your ${mode === "ios" ? "Home Screen" : "device"} for one-tap access to the whales' positions and live activity.`}
      </p>
      {mode === "ios" && (
        <ol className="overflow-hidden rounded-[14px] bg-bg">
          {[
            ["Tap Share in the toolbar below", Share],
            ["Choose “Add to Home Screen”", PlusSquare],
            [owner ? "Open Tidewatch from your Home Screen and turn on alerts" : "Open Tidewatch from your Home Screen", Bell],
          ].map(([text, Icon], i) => {
            const I = Icon as typeof Share;
            return (
              <li key={i} className="flex items-center gap-3 px-3.5 py-3">
                <span className="num inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">{i + 1}</span>
                <span className="flex-1 text-sm">{text as string}</span>
                <I className="size-[18px] shrink-0 text-fg-2" />
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex gap-2">
        {mode === "native" ? (
          <button type="button" className={`${buttonClass("primary")} flex-1`} onClick={install}>
            Install
          </button>
        ) : (
          <button type="button" className={`${buttonClass("primary")} flex-1`} onClick={dismiss}>
            Got it
          </button>
        )}
        <button type="button" className={buttonClass("ghost")} onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
