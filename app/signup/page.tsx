import type { Metadata } from "next";
import { AuthForm } from "@/components/login-form";
import { authConfigured, getSession } from "@/lib/auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign up", robots: { index: false } };

export default async function SignupPage() {
  const session = await getSession();
  return (
    <section className="mx-auto flex max-w-[400px] flex-col gap-6 pb-10 pt-16 md:pt-28">
      <div className="flex flex-col gap-2">
        <h1 className="text-[34px] font-medium leading-10 tracking-[-0.03em]">Create an account</h1>
        <p className="text-base leading-[26px] text-fg-2">Pick a username and password. No email needed.</p>
      </div>
      <AuthForm
        mode="signup"
        signedIn={session?.username ?? null}
        minPassword={MIN_PASSWORD_LENGTH}
        problem={authConfigured() ? undefined : "Accounts aren't set up on the server yet: JWT_SECRET is missing."}
      />
    </section>
  );
}
