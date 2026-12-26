"use client";

import { type ReactElement, useId } from "react";
import type { LogoProps } from "./Logo.js";

interface GlowRegion {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface Glow {
  blur: number;
  region: GlowRegion;
  shape: ReactElement;
}

interface GlowLogoProps extends LogoProps {
  glows: readonly Glow[];
  outline: string;
  size: number;
}

export function GlowLogo({ className, glows, outline, size }: Readonly<GlowLogoProps>) {
  const id = useId();
  const maskId = `${id}-outline`;
  const blurredGlows = glows.map((glow, index) => ({ ...glow, filterId: `${id}-glow-${index}` }));

  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <mask height={size} id={maskId} maskUnits="userSpaceOnUse" width={size} x="0" y="0">
          <path d={outline} fill="#ffffff" />
        </mask>
        {blurredGlows.map(({ blur, filterId, region }) => (
          <filter
            colorInterpolationFilters="sRGB"
            filterUnits="userSpaceOnUse"
            id={filterId}
            key={filterId}
            {...region}
          >
            <feGaussianBlur stdDeviation={blur} />
          </filter>
        ))}
      </defs>
      <path d={outline} fill="#ffffff" />
      <g mask={`url(#${maskId})`}>
        {blurredGlows.map(({ filterId, shape }) => (
          <g filter={`url(#${filterId})`} key={filterId}>
            {shape}
          </g>
        ))}
      </g>
    </svg>
  );
}
