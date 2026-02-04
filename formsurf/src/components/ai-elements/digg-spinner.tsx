"use client";

import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type DiggSpinnerProps = HTMLAttributes<HTMLDivElement> & {
  size?: number;
};

/**
 * DiggSpinner
 * - Three open ring segments that rotate at different speeds/easing.
 * - Colors match `DIGG_spinner.svg`.
 */
export function DiggSpinner({
  className,
  size = 18,
  ...props
}: DiggSpinnerProps) {
  // All arcs share the same radius (stacked on top of each other),
  // matching the outer ring size from `DIGG_spinner.svg`.
  const radius = 24;
  const strokeWidth = 4;

  return (
    <div
      aria-hidden="true"
      className={cn("inline-flex items-center justify-center", className)}
      {...props}
    >
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 56 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <title>Loading</title>
        {/* Outer ring (grey) */}
        <g
          className={cn(
            "origin-center transform-fill animate-spin",
            "motion-reduce:animate-none",
            "animation-duration-[1600ms] [animation-timing-function:cubic-bezier(0.45,0.05,0.55,0.95)]",
          )}
        >
          <circle
            cx="28"
            cy="28"
            r={radius}
            transform="rotate(-90 28 28)"
            stroke="#ACB3A8"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="98 53"
          />
        </g>

        {/* Middle ring (salmon) - same radius, different dash + phase */}
        <g
          className={cn(
            "origin-center transform-fill animate-spin",
            "motion-reduce:animate-none",
            "animation-duration-[1100ms] [animation-timing-function:cubic-bezier(0.4,0,0.2,1)]",
          )}
        >
          <circle
            cx="28"
            cy="28"
            r={radius}
            transform="rotate(-90 28 28)"
            stroke="#CD7A6E"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="72 79"
            strokeDashoffset="34"
          />
        </g>

        {/* Inner ring (beige) - same radius */}
        <g
          className={cn(
            "origin-center transform-fill animate-spin",
            "motion-reduce:animate-none",
            "animation-duration-[1900ms] [animation-timing-function:cubic-bezier(0.35,0.15,0.25,1)]",
          )}
        >
          <circle
            cx="28"
            cy="28"
            r={radius}
            transform="rotate(-90 28 28)"
            stroke="#E9BE95"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="44 107"
            strokeDashoffset="78"
          />
        </g>
      </svg>
    </div>
  );
}
