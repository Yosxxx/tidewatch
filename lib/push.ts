import { sendNotification, setVapidDetails } from "web-push";
import { listSubscriptions, removeSubscription } from "./store";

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

/** Send to every subscribed device. Expired subscriptions (404/410) are removed. */
export async function sendPush(payload: PushPayload): Promise<{ sent: number; failed: number }> {
  if (!pushConfigured()) throw new Error("Push is not configured: set the VAPID keys in .env.local (npm run vapid).");
  const subs = await listSubscriptions();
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
