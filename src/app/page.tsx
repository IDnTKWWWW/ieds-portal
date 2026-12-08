"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { InfinitechMark } from "@/components/ui/InfinitechMark";

export default function HomeRedirectPage() {
  const { user, isHydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isHydrated) return;
    router.replace(user ? "/dashboard" : "/login");
  }, [isHydrated, user, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--chrome-bg)] text-[var(--chrome-text-primary)] px-4">
      <div className="flex items-center gap-3.5 rounded-[12px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-popover)] px-5 py-4 shadow-[var(--shadow-float)]">
        <InfinitechMark variant="framed-dark" size="sm" priority />
        <Loader2
          aria-hidden="true"
          className="h-4 w-4 animate-spin text-[var(--chrome-text-secondary)]"
          strokeWidth={1.75}
        />
        <span className="text-sm font-medium text-[var(--chrome-text-primary)]">
          Initializing Infinitech Enterprise Defense Suite…
        </span>
      </div>
    </div>
  );
}
