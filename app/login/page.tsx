import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { authConfigured, getSession } from "@/lib/auth";
import { listUsers } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage() {
  const [session, hasUsers] = await Promise.all([getSession(), listUsers().then((u) => u.length > 0)]);
  const problem = !authConfigured()
    ? "Sign-in isn't set up on the server yet: JWT_SECRET is missing."
    : !hasUsers
      ? "No users exist yet. Create one with: npm run user -- add <username>"
      : undefined;
  return (
    <section className="mx-auto flex max-w-[400px] flex-col gap-6 pb-10 pt-16 md:pt-28">
      <div className="flex flex-col gap-2">
        <h1 className="text-[34px] font-medium leading-10 tracking-[-0.03em]">Sign in</h1>
        <p className="text-base leading-[26px] text-fg-2">
          Anyone can view this site. Signing in lets you add, edit and remove wallets, change alert settings and turn on
          push notifications.
        </p>
      </div>
      <LoginForm username={session?.username ?? null} problem={problem} />
    </section>
  );
}
