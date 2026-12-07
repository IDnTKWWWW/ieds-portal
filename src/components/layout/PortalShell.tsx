"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import { CommandSidebar } from "@/components/layout/CommandSidebar";

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, isHydrated, dataVersion } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isHydrated && !user) {
      router.replace("/login");
    }
  }, [isHydrated, user, router]);

  if (!isHydrated || !user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F5F9]">
        <ClassificationBanner />
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-sm">
            <Shield className="h-5 w-5 text-[#0B1354] animate-pulse" />
            <span className="font-mono-tabular text-xs font-semibold uppercase tracking-wider text-slate-700">
              Verifying CAC/PIV SIPRNet Session...
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9]">
      <ClassificationBanner />
      <div className="flex flex-1 min-w-0">
        <CommandSidebar />
        <main className="flex-1 min-w-0 overflow-x-hidden tactical-grid-bg">
          <div key={dataVersion} className="mx-auto max-w-[1440px] px-6 py-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
