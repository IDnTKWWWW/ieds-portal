import React from "react";
import Image from "next/image";

type MarkVariant = "brand" | "inverted" | "framed-dark";
type MarkSize = "sm" | "md" | "lg";

const SIZE_MAP: Record<MarkSize, { box: string; px: number; radius: string }> = {
  sm: { box: "h-8 w-8", px: 32, radius: "rounded-[8px]" },
  md: { box: "h-10 w-10", px: 40, radius: "rounded-[10px]" },
  lg: { box: "h-12 w-12", px: 48, radius: "rounded-[12px]" },
};

interface InfinitechMarkProps {
  variant?: MarkVariant;
  size?: MarkSize;
  priority?: boolean;
  className?: string;
}

/**
 * Renders the transparent Infinitech emblem (`infinitech-icon-transparent-ver.png`).
 * Applies an exact `scale-[1.22]` crop inside an overflow-hidden frame to clip the
 * 4 opaque black outer squircle corners (`0..155px` on 2048x2048) while keeping
 * 100% of the inner emblem (`256..1800px`) framed cleanly with generous padding.
 */
export function InfinitechMark({
  variant = "brand",
  size = "md",
  priority = false,
  className = "",
}: InfinitechMarkProps) {
  const dims = SIZE_MAP[size];

  const containerStyle =
    variant === "framed-dark"
      ? "bg-white/[0.06] border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
      : variant === "inverted"
        ? "bg-transparent"
        : "bg-transparent";

  const imageFilter =
    variant === "brand"
      ? ""
      : "brightness-0 invert opacity-95";

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden select-none ${dims.box} ${dims.radius} ${containerStyle} ${className}`}
    >
      <Image
        src="/images/infinitech-icon-transparent-ver.png"
        alt="Infinitech Military Division"
        width={dims.px}
        height={dims.px}
        priority={priority}
        className={`h-full w-full object-cover scale-[1.22] ${imageFilter}`}
      />
    </span>
  );
}
