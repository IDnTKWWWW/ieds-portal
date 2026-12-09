"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Menu, Search } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { PORTAL_ROUTES } from "@/lib/rbac";
import { useDialogFocus } from "@/lib/use-dialog-focus";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import {
  CommandSidebar,
  CommandSidebarContent,
} from "@/components/layout/CommandSidebar";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { OperatorHelpModal } from "@/components/shared/OperatorHelpModal";
import { InfinitechMark } from "@/components/ui/InfinitechMark";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, isHydrated, dataVersion } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerRendered, setDrawerRendered] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const drawerPanelRef = useRef<HTMLDivElement | null>(null);

  if (drawerOpen && !drawerRendered) {
    setDrawerRendered(true);
  }

  useEffect(() => {
    if (!drawerOpen && drawerRendered) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const timer = window.setTimeout(
        () => setDrawerRendered(false),
        reduced ? 0 : 180
      );
      return () => window.clearTimeout(timer);
    }
  }, [drawerOpen, drawerRendered]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useDialogFocus({
    open: drawerOpen,
    onClose: closeDrawer,
    containerRef: drawerPanelRef,
  });

  // Global keyboard shortcuts: Cmd/Ctrl+K for Command Palette, ? for Help/Glossary
  useEffect(() => {
    if (!user) return;

    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHelpOpen(false);
        setDrawerOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (
        e.key === "?" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isEditableElement(e.target) &&
        !paletteOpen &&
        !drawerOpen
      ) {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, [user, paletteOpen, drawerOpen]);

  useEffect(() => {
    if (isHydrated && !user) {
      router.replace("/login");
    }
  }, [isHydrated, user, router]);

  if (!isHydrated || !user) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--surface-page)]">
        <ClassificationBanner />
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="flex items-center gap-3 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-5 py-4 shadow-[var(--shadow-sm)]">
            <InfinitechMark variant="brand" size="sm" priority />
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 animate-spin text-[var(--accent)]"
              strokeWidth={1.75}
            />
            <span className="text-sm font-medium text-[var(--text-secondary)]">
              Verifying CAC session…
            </span>
          </div>
        </div>
      </div>
    );
  }

  const currentRoute =
    PORTAL_ROUTES.find(
      (r) => pathname === r.path || pathname.startsWith(`${r.path}/`)
    ) ?? PORTAL_ROUTES[0];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)]">
      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-[8px] focus:bg-[var(--accent)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-medium focus:text-white focus:shadow-[var(--shadow-float)] focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to main content
      </a>

      <ClassificationBanner />

      {/* Mobile / Tablet Navigation Bar (< lg) */}
      <div className="lg:hidden sticky top-8 z-30 flex h-12 items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--surface-card)] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            className="ieds-press ieds-touch-target inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <Menu aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <InfinitechMark variant="brand" size="sm" />
          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
            {currentRoute.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="ieds-press ieds-touch-target inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <Search aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <span
            translate="no"
            className="shrink-0 font-mono-tabular text-xs text-[var(--text-muted)]"
          >
            {user.badge_id}
          </span>
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer (Focus-Trapped) */}
      {drawerRendered && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          data-state={drawerOpen ? "open" : "closed"}
          onClick={closeDrawer}
          className="ieds-drawer-backdrop lg:hidden fixed inset-0 z-50 bg-[#07080D]/60 backdrop-blur-[2px]"
        >
          <div
            ref={drawerPanelRef}
            tabIndex={-1}
            data-state={drawerOpen ? "open" : "closed"}
            onClick={(e) => e.stopPropagation()}
            className="ieds-drawer-panel h-full w-72 max-w-[85vw] overscroll-contain border-r border-[var(--chrome-hairline)] shadow-[var(--shadow-float)] outline-none"
          >
            <CommandSidebarContent
              onNavigate={closeDrawer}
              onCloseMobile={closeDrawer}
              onOpenCommandPalette={() => setPaletteOpen(true)}
              onOpenHelp={() => setHelpOpen(true)}
            />
          </div>
        </div>
      )}

      <div className="flex flex-1 min-w-0">
        <CommandSidebar
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-w-0 overflow-x-hidden outline-none"
        >
          <div
            key={dataVersion}
            className="mx-auto max-w-[1480px] px-4 sm:px-6 lg:px-8 py-6"
          >
            {children}
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <OperatorHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
