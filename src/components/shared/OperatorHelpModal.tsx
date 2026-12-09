"use client";

import React from "react";
import { TacticalModal } from "@/components/shared/TacticalModal";

const SHORTCUTS: ReadonlyArray<{ keys: string; description: string }> = [
  {
    keys: "⌘K / Ctrl+K",
    description: "Open command palette to jump to contracts, modules, or roles",
  },
  {
    keys: "?",
    description: "Open this keyboard shortcuts & defense glossary sheet",
  },
  {
    keys: "Esc",
    description: "Close active dialog, command palette, or sidebar popover",
  },
  {
    keys: "← / →",
    description: "Move between segmented tabs inside any workbench",
  },
  {
    keys: "↑ / ↓",
    description: "Navigate command palette results and CAC role menu options",
  },
];

const GLOSSARY: ReadonlyArray<{ term: string; definition: string }> = [
  {
    term: "BP1–BP5",
    definition:
      "Sequential stage gates: Procurement (BP1), Weapons R&D (BP2), CNC Fabrication (BP3), Live-Fire QA (BP4), and ITAR Dispatch (BP5).",
  },
  {
    term: "CAC / PIV",
    definition:
      "DoD Common Access Card / Personal Identity Verification hardware smart-card authentication.",
  },
  {
    term: "CAGE",
    definition:
      "Commercial and Government Entity 5-character identifier assigned to vetted defense partners.",
  },
  {
    term: "DDTC & DSP-5",
    definition:
      "Directorate of Defense Trade Controls registration and permanent ITAR export license form.",
  },
  {
    term: "AS9100D & MOA",
    definition:
      "Aerospace quality certification standard; ballistic dispersion measured in Minutes of Angle (limit ≤ 1.25 MOA, pressure ≤ 580 MPa).",
  },
  {
    term: "HSM-SEC-01",
    definition:
      "FIPS 140-2 Level 3 hardware security module sealing dispatches and sequential SHA-256 audit chain entries.",
  },
  {
    term: "BO1 / BO4 / BO5",
    definition:
      "Official generated PDF records: Contract Award (BO1), AS9100 Ballistic Certificate (BO4), and ITAR Export Manifest (BO5).",
  },
];

export function OperatorHelpModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts & defense glossary"
      subtitle="Navigation accelerators and plain-language definitions for domain terms across IEDS."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-6">
        <section aria-label="Keyboard shortcuts">
          <h3 className="text-xs font-medium text-[var(--text-muted)]">
            Keyboard shortcuts
          </h3>
          <dl className="mt-2 divide-y divide-[var(--hairline)] rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-page)]">
            {SHORTCUTS.map((item) => (
              <div
                key={item.keys}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <dd className="text-[var(--text-secondary)]">
                  {item.description}
                </dd>
                <dt className="shrink-0">
                  <kbd
                    translate="no"
                    className="inline-flex items-center rounded-[5px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    {item.keys}
                  </kbd>
                </dt>
              </div>
            ))}
          </dl>
        </section>

        <section aria-label="Defense and compliance acronyms">
          <h3 className="text-xs font-medium text-[var(--text-muted)]">
            Defense &amp; compliance terminology
          </h3>
          <dl className="mt-2 divide-y divide-[var(--hairline)] rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-card)]">
            {GLOSSARY.map((entry) => (
              <div
                key={entry.term}
                className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-3.5 py-2.5 text-xs"
              >
                <dt
                  translate="no"
                  className="sm:col-span-3 font-mono-tabular font-medium text-[var(--accent)]"
                >
                  {entry.term}
                </dt>
                <dd className="sm:col-span-9 leading-relaxed text-[var(--text-secondary)]">
                  {entry.definition}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </TacticalModal>
  );
}
