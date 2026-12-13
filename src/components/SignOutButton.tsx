"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface SignOutButtonProps {
  className?: string;
}

export function SignOutButton({ className }: SignOutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className={
        className ??
        "inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent disabled:opacity-65"
      }
    >
      <LogOut className="size-4" />
      <span>{loading ? "Signing out…" : "Sign out"}</span>
    </button>
  );
}
