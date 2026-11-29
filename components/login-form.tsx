"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LockKeyhole, User } from "lucide-react";
import { MAX_USERNAME, MIN_PASSWORD, MIN_USERNAME } from "@/lib/rules";
import { buttonClass, Card, cn } from "./ui";

const fieldClass = "flex h-12 items-center gap-2 rounded-xl border border-line bg-bg px-3.5 focus-within:border-fg-3";

export async function logOut() {
  await fetch("/api/auth/logout", { method: "POST" });
}

/** Log in and Sign up share this form; `mode` picks the endpoint and wording. */
export function AuthForm({
  mode,
  signedIn,
  problem,
}: {
  mode: "login" | "signup";
  signedIn: string | null;
  problem?: string;
}) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const userInput = useRef<HTMLInputElement>(null);
  const passInput = useRef<HTMLInputElement>(null);
  useEffect(() => userInput.current?.focus(), []);
  const signup = mode === "signup";

  if (signedIn) {
    return (
      <Card className="flex flex-col gap-4 p-6">
        <p className="text-base">
          You&apos;re logged in as <span className="font-medium">{signedIn}</span>.
        </p>
        <div className="flex gap-2">
          <Link href="/" className={buttonClass("primary")}>
            Go to overview
          </Link>
          <button
            type="button"
            className={buttonClass("ghost")}
            onClick={async () => {
              await logOut();
              router.refresh();
            }}
          >
            Log out
          </button>
        </div>
      </Card>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: secret }),
      });
      if (!res.ok) {
        setError(((await res.json().catch(() => ({}))) as { error?: string }).error || "Something went wrong.");
        if (!signup) setSecret("");
        passInput.current?.focus();
        return;
      }
      router.replace("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const disabled = !!problem;
  return (
    <Card className="p-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-[13px] font-medium">Username</span>
          <span className={fieldClass}>
            <User className="size-4 shrink-0 text-fg-3" />
            <input
              ref={userInput}
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(signup ? e.target.value.toLowerCase() : e.target.value)}
              className="w-full bg-transparent text-[15px] outline-none"
              required
              minLength={signup ? MIN_USERNAME : undefined}
              maxLength={MAX_USERNAME}
              disabled={disabled}
            />
          </span>
          {signup && <span className="text-xs text-fg-3">At least {MIN_USERNAME} characters.</span>}
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-[13px] font-medium">Password</span>
          <span className={fieldClass}>
            <LockKeyhole className="size-4 shrink-0 text-fg-3" />
            <input
              ref={passInput}
              type={show ? "text" : "password"}
              name="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              className="num w-full bg-transparent text-[15px] outline-none"
              required
              minLength={signup ? MIN_PASSWORD : undefined}
              disabled={disabled}
            />
            <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)} className="text-fg-3 hover:text-fg">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </span>
          {signup && <span className="text-xs text-fg-3">At least {MIN_PASSWORD} characters.</span>}
        </label>
        {error && <p className="rounded-lg bg-short-soft px-3 py-2 text-sm text-short">{error}</p>}
        {problem && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{problem}</p>}
        <button type="submit" className={cn(buttonClass("primary"), "w-full")} disabled={busy || !username || !secret || disabled}>
          {busy ? (signup ? "Creating account…" : "Checking…") : signup ? "Create account" : "Log in"}
        </button>
        <p className="text-center text-sm text-fg-2">
          {signup ? "Already have an account? " : "New here? "}
          <Link href={signup ? "/login" : "/signup"} className="font-medium text-fg hover:underline">
            {signup ? "Log in" : "Create an account"}
          </Link>
        </p>
      </form>
    </Card>
  );
}
