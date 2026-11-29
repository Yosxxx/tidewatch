"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LockKeyhole, User } from "lucide-react";
import { buttonClass, Card, cn } from "./ui";

const fieldClass = "flex h-12 items-center gap-2 rounded-xl border border-line bg-bg px-3.5 focus-within:border-fg-3";

export function LoginForm({ username: signedIn, problem }: { username: string | null; problem?: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const userInput = useRef<HTMLInputElement>(null);
  const passInput = useRef<HTMLInputElement>(null);
  useEffect(() => userInput.current?.focus(), []);

  if (signedIn) {
    return (
      <Card className="flex flex-col gap-4 p-6">
        <p className="text-base">
          You&apos;re signed in as <span className="font-medium">{signedIn}</span> on this device.
        </p>
        <div className="flex gap-2">
          <button type="button" className={buttonClass("primary")} onClick={() => router.push("/wallets")}>
            Manage wallets
          </button>
          <button
            type="button"
            className={buttonClass("ghost")}
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              router.refresh();
            }}
          >
            Sign out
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
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        setError(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't sign in.");
        setPassword("");
        passInput.current?.focus();
        return;
      }
      router.replace("/wallets");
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
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-transparent text-[15px] outline-none"
              required
              disabled={disabled}
            />
          </span>
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-[13px] font-medium">Password</span>
          <span className={fieldClass}>
            <LockKeyhole className="size-4 shrink-0 text-fg-3" />
            <input
              ref={passInput}
              type={show ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="num w-full bg-transparent text-[15px] outline-none"
              required
              disabled={disabled}
            />
            <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)} className="text-fg-3 hover:text-fg">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </span>
        </label>
        {error && <p className="rounded-lg bg-short-soft px-3 py-2 text-sm text-short">{error}</p>}
        {problem && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{problem}</p>}
        <button type="submit" className={cn(buttonClass("primary"), "w-full")} disabled={busy || !username || !password || disabled}>
          {busy ? "Checking…" : "Sign in"}
        </button>
        <p className="text-xs text-fg-3">You&apos;ll stay signed in on this device for 90 days.</p>
      </form>
    </Card>
  );
}
