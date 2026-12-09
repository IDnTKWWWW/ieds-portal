"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Shallowly synchronizes a string state value with a URL query parameter
 * without scrolling or polluting browser history.
 */
export function useUrlParam<T extends string>(
  paramKey: string,
  defaultValue: T,
  allowedValues?: readonly T[]
): [T, (next: T) => void] {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const raw = searchParams.get(paramKey);
  const value: T =
    raw !== null && (!allowedValues || allowedValues.includes(raw as T))
      ? (raw as T)
      : defaultValue;

  const setValue = useCallback(
    (next: T) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === defaultValue || next === "") {
        params.delete(paramKey);
      } else {
        params.set(paramKey, next);
      }
      const query = params.toString();
      const target = query ? `${pathname}?${query}` : pathname;
      router.replace(target, { scroll: false });
    },
    [defaultValue, paramKey, pathname, router, searchParams]
  );

  return [value, setValue];
}
