"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useUsername } from "./owner";

/** Footer: a quiet "Sign in" link for visitors, "Signed in as <name> · Sign out" when signed in. */
export function OwnerLink() {
  const username = useUsername();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!username) {
    return (
      <Link href="/login" className="hover:text-fg-2">
        Sign in
      </Link>
    );
  }
  return (
    <span>
      Signed in as {username} ·{" "}
      <button
        type="button"
        disabled={busy}
        className="underline-offset-2 hover:text-fg-2 hover:underline"
        onClick={async () => {
          setBusy(true);
          await fetch("/api/auth/logout", { method: "POST" });
          router.refresh();
          setBusy(false);
        }}
      >
        Sign out
      </button>
    </span>
  );
}
