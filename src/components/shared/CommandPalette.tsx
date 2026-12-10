"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Cpu,
  Crosshair,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Link2,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getContractsModuleData,
  verifyAuditChain,
} from "@/lib/ieds-service";
import {
  CONTRACT_STAGE_META,
  getRouteAccessForRole,
  PORTAL_ROUTES,
  ROLE_METADATA,
  routeForContractStage,
  type PortalRoutePath,
} from "@/lib/rbac";
import { useDialogFocus } from "@/lib/use-dialog-focus";
import { extractErrorMessage } from "@/lib/format";
import type { ContractPipelineRow } from "@/types/ieds";
import { toast } from "@/components/ui/ToastProvider";

const ROUTE_ICONS: Record<
  PortalRoutePath,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  "/dashboard": LayoutDashboard,
  "/contracts": FileText,
  "/engineering": Cpu,
  "/manufacturing": Wrench,
  "/qa-testing": Crosshair,
  "/itar-compliance": ShieldAlert,
};

interface PaletteCommand {
  id: string;
  group: "Modules" | "Active contracts" | "Quick actions" | "Switch CAC role";
  label: string;
  subtitle?: string;
  badge?: string;
  active?: boolean;
  keywords: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  onSelect: () => void | Promise<void>;
}

const GROUP_ORDER: ReadonlyArray<PaletteCommand["group"]> = [
  "Modules",
  "Active contracts",
  "Quick actions",
  "Switch CAC role",
];

export function CommandPalette({
  open,
  onClose,
  onOpenHelp,
}: {
  open: boolean;
  onClose: () => void;
  onOpenHelp: () => void;
}) {
  const router = useRouter();
  const { user, demoUsers, switchRole } = useAuth();
  const listboxId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [rendered, setRendered] = useState(open);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [contracts, setContracts] = useState<ContractPipelineRow[]>([]);

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    if (!open && rendered) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const timer = window.setTimeout(() => {
        setRendered(false);
        setQuery("");
        setActiveIndex(0);
      }, reduced ? 0 : 140);
      return () => window.clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getContractsModuleData()
      .then((res) => {
        if (active) setContracts(res.contracts);
      })
      .catch(() => {
        if (active) setContracts([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useDialogFocus({
    open,
    onClose,
    containerRef: panelRef,
    initialFocusRef: inputRef,
  });

  const runAndClose = useCallback(
    async (action: () => void | Promise<void>) => {
      onClose();
      try {
        await action();
      } catch (err) {
        toast.error(
          "Command failed",
          extractErrorMessage(err, "Unable to complete the requested action.")
        );
      }
    },
    [onClose]
  );

  const allCommands = useMemo<PaletteCommand[]>(() => {
    if (!user) return [];

    const moduleCommands: PaletteCommand[] = PORTAL_ROUTES.map((route) => {
      const access = getRouteAccessForRole(user.role, route.path);
      const isPrimary = access === "PRIMARY" && route.path !== "/dashboard";
      return {
        id: `nav-${route.path}`,
        group: "Modules",
        label: route.label,
        subtitle: route.description,
        badge:
          route.bpCode === "EXEC-CMD"
            ? "Overview"
            : isPrimary
              ? `${route.bpCode} · Primary`
              : route.bpCode,
        keywords: `${route.label} ${route.shortLabel} ${route.bpCode} ${route.description}`,
        icon: ROUTE_ICONS[route.path],
        onSelect: () => {
          router.push(route.path);
        },
      };
    });

    const contractCommands: PaletteCommand[] = contracts.map((row) => {
      const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
      return {
        id: `contract-${row.contract.id}`,
        group: "Active contracts",
        label: row.contract.contract_number,
        subtitle: `${row.contract.title} · ${row.partner.organization_name}`,
        badge: stageMeta.shortLabel,
        keywords: `${row.contract.contract_number} ${row.contract.title} ${row.partner.organization_name} ${row.partner.cage_code} ${stageMeta.label}`,
        icon: FileText,
        onSelect: () => {
          router.push(routeForContractStage(row.contract.stage, row.contract.id));
        },
      };
    });

    const quickActions: PaletteCommand[] = [
      {
        id: "action-verify-chain",
        group: "Quick actions",
        label: "Verify SHA-256 audit chain",
        subtitle: "Recompute all cryptographic audit hashes from genesis",
        badge: "HSM-SEC-01",
        keywords: "verify audit chain sha256 hsm integrity tamper check",
        icon: ShieldCheck,
        onSelect: async () => {
          const res = await verifyAuditChain();
          if (res.intact) {
            toast.success(
              `HSM verified · ${res.verified_count} of ${res.total_records} records intact`,
              "Zero hash mismatches across the audit ledger."
            );
          } else {
            toast.error(
              `Chain compromised at ${res.first_broken_log_id}`,
              res.reason ?? "Inspect the Cryptographic Audit Ledger to restore."
            );
          }
        },
      },
      {
        id: "action-audit-ledger",
        group: "Quick actions",
        label: "Open cryptographic audit ledger",
        subtitle: "Inspect SHA-256 chain entries and tamper detection",
        badge: "BP5",
        keywords: "audit ledger logs hash chain itar compliance",
        icon: Link2,
        onSelect: () => {
          router.push("/itar-compliance?tab=audit");
        },
      },
      {
        id: "action-help",
        group: "Quick actions",
        label: "Keyboard shortcuts & defense glossary",
        subtitle: "Accelerators and plain-language definitions for IEDS acronyms",
        badge: "?",
        keywords: "help shortcuts glossary cage ddtc as9100 moa hsm acronyms",
        icon: HelpCircle,
        onSelect: () => {
          onOpenHelp();
        },
      },
    ];

    const roleCommands: PaletteCommand[] = demoUsers.map((demoUser) => {
      const meta = ROLE_METADATA[demoUser.role];
      const isCurrent = demoUser.role === user.role;
      return {
        id: `role-${demoUser.badge_id}`,
        group: "Switch CAC role",
        label: meta.label,
        subtitle: `${demoUser.full_name} · ${demoUser.badge_id}`,
        badge: isCurrent ? "Active" : meta.shortBadge,
        active: isCurrent,
        keywords: `role switch cac ${meta.label} ${demoUser.full_name} ${demoUser.badge_id} ${meta.shortBadge}`,
        icon: UserCheck,
        onSelect: async () => {
          if (isCurrent) return;
          const res = await switchRole(demoUser.role);
          if (res.success && res.user) {
            toast.success(
              `Switched session to ${meta.label}`,
              `${res.user.full_name} · ${res.user.badge_id}`
            );
          } else {
            toast.error(
              "Role switch failed",
              res.error ?? "Unable to switch session"
            );
          }
        },
      };
    });

    return [
      ...moduleCommands,
      ...contractCommands,
      ...quickActions,
      ...roleCommands,
    ];
  }, [user, contracts, demoUsers, router, onOpenHelp, switchRole]);

  const filteredCommands = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return allCommands;
    const terms = trimmed.split(/\s+/);
    return allCommands.filter((cmd) => {
      const haystack = cmd.keywords.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [allCommands, query]);

  const boundedIndex =
    filteredCommands.length === 0
      ? -1
      : Math.min(activeIndex, filteredCommands.length - 1);

  const groupedSections = useMemo(() => {
    const groups: Array<{
      group: PaletteCommand["group"];
      items: Array<{ cmd: PaletteCommand; flatIndex: number }>;
    }> = [];

    let cursor = 0;
    for (const groupName of GROUP_ORDER) {
      const matches = filteredCommands.filter((c) => c.group === groupName);
      if (matches.length > 0) {
        groups.push({
          group: groupName,
          items: matches.map((cmd) => ({ cmd, flatIndex: cursor++ })),
        });
      }
    }
    return groups;
  }, [filteredCommands]);

  const flatOrdered = useMemo(
    () => groupedSections.flatMap((section) => section.items.map((i) => i.cmd)),
    [groupedSections]
  );

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (flatOrdered.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = (boundedIndex + 1) % flatOrdered.length;
      setActiveIndex(next);
      optionRefs.current[next]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = (boundedIndex - 1 + flatOrdered.length) % flatOrdered.length;
      setActiveIndex(next);
      optionRefs.current[next]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && boundedIndex >= 0) {
      e.preventDefault();
      const selected = flatOrdered[boundedIndex];
      if (selected) {
        void runAndClose(selected.onSelect);
      }
    }
  }

  if (!rendered) return null;

  const state = open ? "open" : "closed";
  const activeOptionId =
    boundedIndex >= 0 && flatOrdered[boundedIndex]
      ? `palette-opt-${flatOrdered[boundedIndex].id}`
      : undefined;

  return (
    <div
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
      className="ieds-modal-backdrop fixed inset-0 z-50 flex items-start justify-center bg-[#07080D]/60 px-4 pt-[10vh] backdrop-blur-[2px]"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        className="ieds-palette-panel flex w-full max-w-[600px] max-h-[72vh] flex-col overflow-hidden rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] shadow-[var(--shadow-float)] outline-none"
      >
        {/* Search Combobox Header */}
        <div className="flex items-center gap-3 border-b border-[var(--hairline)] px-4 py-3">
          <Search
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            strokeWidth={1.5}
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label="Search modules, contracts, actions, or CAC demo roles"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to a contract, module, action, or CAC role…"
            className="h-8 w-full bg-transparent text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="ieds-press ieds-touch-target inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex shrink-0 items-center rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              Esc
            </kbd>
          )}
        </div>

        {/* Grouped Command Listbox */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Available commands"
          className="flex-1 overflow-y-auto overscroll-contain p-2"
        >
          {flatOrdered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No matching commands or contracts
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Try a contract number like{" "}
                <span translate="no" className="font-mono-tabular">
                  N00024-26-C-0312
                </span>
                , a gate like{" "}
                <span translate="no" className="font-mono-tabular">
                  BP4
                </span>
                , or a role name.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedSections.map((section) => (
                <div key={section.group}>
                  <div className="px-2.5 pb-1 pt-1 text-[11px] font-medium text-[var(--text-muted)]">
                    {section.group}
                  </div>
                  <div className="space-y-0.5">
                    {section.items.map(({ cmd, flatIndex }) => {
                      const Icon = cmd.icon;
                      const isHighlighted = flatIndex === boundedIndex;
                      return (
                        <button
                          key={cmd.id}
                          ref={(el) => {
                            optionRefs.current[flatIndex] = el;
                          }}
                          id={`palette-opt-${cmd.id}`}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => void runAndClose(cmd.onSelect)}
                          className={`flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                            isHighlighted
                              ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--surface-page)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              aria-hidden="true"
                              className={`h-4 w-4 shrink-0 ${
                                isHighlighted
                                  ? "text-[var(--accent)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                              strokeWidth={1.5}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                {cmd.label}
                              </div>
                              {cmd.subtitle && (
                                <div className="truncate text-xs text-[var(--text-muted)]">
                                  {cmd.subtitle}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {cmd.active && (
                              <Check
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-[var(--status-pass)]"
                                strokeWidth={2}
                              />
                            )}
                            {cmd.badge && (
                              <span
                                translate="no"
                                className="rounded-[5px] border border-[var(--hairline)] bg-[var(--surface-page)] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[var(--text-secondary)]"
                              >
                                {cmd.badge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quiet Footer Hint Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-page)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-3 font-mono-tabular">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span>IEDS quick command</span>
        </div>
      </div>
    </div>
  );
}
