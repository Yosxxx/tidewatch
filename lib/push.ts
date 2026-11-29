import { sendNotification, setVapidDetails } from "web-push";
import { listSubscriptions, removeSubscription, type StoredSubscription, type User } from "./store";

export type PushPayload = {
  title: string;
  body: string;
  tag?: string; // notifications with the same tag replace each other
  url?: string; // opened when the notification is clicked
};

let configured: boolean | null = null;

export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (configured = false);
  setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@localhost", pub, priv);
  return (configured = true);
}

/**
 * Whether a device should get an alert about a wallet's event.
 * - Owner devices (and old ones saved before accounts): the owner's settings, i.e. `notify`.
 * - Member devices: everything the site shows (`notable`) except wallets that member muted.
 * - Devices of deleted accounts: nothing.
 */
export function wantsAlert(
  sub: StoredSubscription,
  users: Map<string, User>,
  e: { address: string; notify: boolean; notable: boolean },
): boolean {
  if (!sub.username) return e.notify;
  const user = users.get(sub.username);
  if (!user) return false;
  if (user.role === "owner") return e.notify;
  return e.notable && !(user.muted ?? []).includes(e.address);
}

/** Send to subscribed devices (all of them, or those `to` picks). Expired subscriptions (404/410) are removed. */
export async function sendPush(
  payload: PushPayload,
  to: (sub: StoredSubscription) => boolean = () => true,
): Promise<{ sent: number; failed: number }> {
  if (!pushConfigured()) throw new Error("Push is not configured: set the VAPID keys in .env.local (npm run vapid).");
  const subs = (await listSubscriptions()).filter(to);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60, urgency: "high" });
        sent++;
      } catch (err) {
        failed++;
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await removeSubscription(sub.endpoint);
        else console.error("[push] send failed", status, (err as Error).message);
      }
    }),
  );
  return { sent, failed };
}
