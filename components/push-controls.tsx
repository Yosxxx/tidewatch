"use client";

import { useEffect, useState } from "react";
import { BellRing, Check, Smartphone } from "lucide-react";
import { useActivity } from "./activity";
import { buttonClass } from "./ui";

type State = "loading" | "unsupported" | "ios-install" | "no-key" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Lets this device subscribe to Web Push. Notifications are sent by the watcher
 * (npm run watcher), so they arrive even when the app is closed.
 */
export function PushControls({ vapidKey }: { vapidKey?: string }) {
  const { message } = useActivity();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(isIOS() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (!vapidKey) return setState("no-key");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })();
  }, [vapidKey]);

  async function enable() {
    setBusy(true);
    try {
      // Must be called from a click: iOS and Safari only allow the prompt after a user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey!) });
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
      if (!res.ok) throw new Error("Couldn't save the subscription");
      setState("on");
      message("Push notifications are on for this device");
    } catch (err) {
      message((err as Error).message || "Couldn't turn on notifications", "error");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
      message("Push notifications are off for this device");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      message(data.sent ? `Test sent to ${data.sent} device${data.sent === 1 ? "" : "s"}` : "No devices subscribed yet", data.sent ? "ok" : "error");
    } catch (err) {
      message((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const text: Record<State, string> = {
    loading: "Checking this device…",
    unsupported: "This browser doesn't support push notifications.",
    "ios-install": "On iPhone and iPad, add Tidewatch to your Home Screen first (Share → Add to Home Screen), then open it from there to turn on alerts.",
    "no-key": "Push isn't configured on the server yet. Run `npm run vapid` and add the keys to .env.local.",
    denied: "Notifications are blocked for this site. Allow them in your browser's site settings, then reload.",
    off: "Push notifications are off on this device.",
    on: "Push notifications are on",
  };

  return (
    <div className="flex flex-col gap-3">
      {state === "on" ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-long-soft px-3.5 py-3 text-sm text-long">
          <Check className="size-4 shrink-0" />
          {text.on}
        </div>
      ) : (
        <div className="flex gap-3 rounded-xl bg-bg px-3.5 py-3">
          {state === "ios-install" ? <Smartphone className="mt-0.5 size-4 shrink-0 text-fg-2" /> : <BellRing className="mt-0.5 size-4 shrink-0 text-fg-2" />}
          <p className="text-sm leading-relaxed text-fg-2">{text[state]}</p>
        </div>
      )}
      {(state === "off" || state === "on") && (
        <div className="flex gap-2">
          {state === "off" ? (
            <button type="button" className={buttonClass("primary")} onClick={enable} disabled={busy}>
              Turn on push alerts
            </button>
          ) : (
            <>
              <button type="button" className={buttonClass("secondary")} onClick={test} disabled={busy}>
                Send test
              </button>
              <button type="button" className={buttonClass("ghost")} onClick={disable} disabled={busy}>
                Turn off
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
