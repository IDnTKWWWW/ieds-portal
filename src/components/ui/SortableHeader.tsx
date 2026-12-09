"use client";

import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string> {
  key: K;
  direction: SortDirection;
}

export function toggleSort<K extends string>(
  current: SortState<K> | null,
  key: K,
  defaultDirection: SortDirection = "asc"
): SortState<K> {
  if (current && current.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  return { key, direction: defaultDirection };
}

export function SortableHeader<K extends string>({
  label,
  sortKey,
  activeSort,
  onSort,
  align = "left",
  className = "",
}: {
  label: string;
  sortKey: K;
  activeSort: SortState<K> | null;
  onSort: (key: K) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const isActive = activeSort?.key === sortKey;
  const ariaSort: "none" | "ascending" | "descending" = !isActive
    ? "none"
    : activeSort.direction === "asc"
      ? "ascending"
      : "descending";

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`font-medium whitespace-nowrap ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`ieds-press inline-flex items-center gap-1 rounded-[4px] py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 cursor-pointer ${
          align === "right" ? "flex-row-reverse" : ""
        } ${
          isActive
            ? "text-[var(--text-primary)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          activeSort.direction === "asc" ? (
            <ArrowUp
              aria-hidden="true"
              className="h-3 w-3 shrink-0 text-[var(--accent)]"
              strokeWidth={1.75}
            />
          ) : (
            <ArrowDown
              aria-hidden="true"
              className="h-3 w-3 shrink-0 text-[var(--accent)]"
              strokeWidth={1.75}
            />
          )
        ) : (
          <ArrowUpDown
            aria-hidden="true"
            className="h-3 w-3 shrink-0 opacity-50"
            strokeWidth={1.5}
          />
        )}
      </button>
    </th>
  );
}
