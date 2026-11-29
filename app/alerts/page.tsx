import type { Metadata } from "next";
import { AlertsView } from "@/components/alerts-view";
import { AutoRefresh } from "@/components/auto-refresh";
import { getActivity } from "@/lib/data";
import { getSettings, listWallets } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Alerts" };

export default async function AlertsPage() {
  const [events, wallets, settings] = await Promise.all([getActivity({ limit: 400 }), listWallets(), getSettings()]);
  return (
    <>
      <AutoRefresh seconds={30} />
      <AlertsView events={events} wallets={wallets} initialSettings={settings} vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY} />
    </>
  );
}
