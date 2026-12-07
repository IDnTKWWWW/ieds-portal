"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export default function HomeRedirectPage() {
  const { user, isHydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isHydrated) return;
    router.replace(user ? "/dashboard" : "/login");
  }, [isHydrated, user, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B1354] text-white">
      <div className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/5 px-5 py-4">
        <Shield className="h-5 w-5 text-emerald-400 animate-pulse" />
        <span className="font-mono-tabular text-xs uppercase tracking-widest">
          Initializing Infinitech Enterprise Defense Suite...
        </span>
      </div>
    </div>
  );
}
